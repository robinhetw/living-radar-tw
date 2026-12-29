/** 環境部 AQX_P_432 的下載與驗證。只用 Node 內建功能，排程環境不需要 npm install。 */
import { AIR } from '../../src/config/scoring.ts';
import { inBbox } from '../../src/lib/geo.ts';
import { GENERAL_STATIONS, MIN_VALID_STATIONS } from './stations.ts';

export const ENDPOINT = 'https://data.moenv.gov.tw/api/v2/aqx_p_432';
/** 全國約 85 站，正常回應不到 100KB。 */
const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 30_000;
/** 發布時間可比本機時鐘快多少。 */
const CLOCK_SKEW_MS = 15 * 60_000;
const TAIPEI_OFFSET_MS = 8 * 3_600_000;

export interface AqiFile {
  /** ISO 8601，固定為 +08:00。 */
  publishedAt: string;
  stations: { id: string; name: string; lat: number; lng: number; aqi: number }[];
}

/**
 * 訊息可以直接輸出的錯誤。訊息只能由固定文字、數字與 HTTP 狀態碼組成，
 * 不可放入 URL、回應內容或其他錯誤的 message，因為裡面可能有金鑰。
 */
export class AqiError extends Error {
  readonly retryable: boolean;
  constructor(message: string, retryable = false) {
    super(message);
    this.retryable = retryable;
  }
}

/** 只取出系統錯誤碼（例如 ECONNRESET），不取 message。 */
export function errorCode(error: unknown): string {
  const { name, code, cause } = (error ?? {}) as { name?: unknown; code?: unknown; cause?: { code?: unknown } };
  const found = [cause?.code, code, name].find((x) => typeof x === 'string' && /^[A-Za-z][A-Za-z0-9_]{2,40}$/.test(x));
  return typeof found === 'string' ? found : 'UNKNOWN';
}

export async function download(
  key: string,
  { endpoint = ENDPOINT, maxBytes = MAX_BYTES, timeoutMs = TIMEOUT_MS } = {},
): Promise<string> {
  const query = new URLSearchParams({ format: 'JSON', limit: '1000', api_key: key });
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    const response = await fetch(`${endpoint}?${query}`, {
      // 金鑰在查詢字串裡，跟隨轉址可能把它送到別的主機。
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status !== 200 || response.body === null) {
      await response.body?.cancel();
      throw new AqiError(`環境部 API 回應 HTTP ${response.status}`, response.status >= 500 || response.status === 429);
    }
    // 邊收邊算，不信任 Content-Length。
    for await (const chunk of response.body) {
      bytes += chunk.byteLength;
      if (bytes > maxBytes) throw new AqiError(`回應超過大小上限 ${maxBytes} bytes`);
      chunks.push(chunk);
    }
  } catch (error) {
    if (error instanceof AqiError) throw error;
    throw new AqiError(`環境部 API 連線失敗（${errorCode(error)}）`, true);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function parseRows(text: string): Record<string, unknown>[] {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new AqiError('回應不是合法的 JSON，請確認金鑰是否有效', true);
  }
  const rows = Array.isArray(body) ? body : (body as { records?: unknown } | null)?.records;
  if (!Array.isArray(rows)) throw new AqiError('回應沒有資料列，請確認金鑰是否有效');
  return rows.filter((row) => typeof row === 'object' && row !== null);
}

/** 「2026/12/29 10:00:00」（台灣時間）轉為毫秒；格式不符或日期不存在時為 null。 */
function parsePublishTime(value: unknown): number | null {
  const match = /^(\d{4})[/-](\d{2})[/-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(value ?? '').trim());
  if (!match) return null;
  const [, y, mo, d, h, mi, s = '00'] = match;
  const ms = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}+08:00`);
  return Number.isFinite(ms) && toTaipeiIso(ms).startsWith(`${y}-${mo}-${d}T${h}`) ? ms : null;
}

function toTaipeiIso(ms: number): string {
  return `${new Date(ms + TAIPEI_OFFSET_MS).toISOString().slice(0, 19)}+08:00`;
}

/** 空字串、「ND」、「-」等一律為 null，不可變成 0。 */
function parseDecimal(value: unknown): number | null {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  return /^\d{1,3}(\.\d{1,12})?$/.test(text) ? Number(text) : null;
}

/** 驗證整份回應並轉成輸出格式；任一項不合格即丟出 AqiError，不產生部分結果。 */
export function buildAqi(text: string, now = Date.now()): AqiFile {
  const rows = parseRows(text);

  const valid = GENERAL_STATIONS.flatMap(({ id, name, county }) =>
    rows
      // 同時比對名稱與縣市：測站編號若重新分配，寧可少一站也不要張冠李戴。
      .filter((row) => String(row.siteid) === id && row.sitename === name && row.county === county)
      .flatMap((row) => {
        const time = parsePublishTime(row.publishtime);
        const aqi = parseDecimal(row.aqi);
        const lat = parseDecimal(row.latitude);
        const lng = parseDecimal(row.longitude);
        if (time === null || aqi === null || aqi > 500 || lat === null || lng === null) return [];
        return inBbox({ lat, lng }) ? [{ id, name, county, lat, lng, aqi, time }] : [];
      }),
  );
  if (valid.length === 0) throw new AqiError('沒有任何有效的雙北一般站資料');

  const latest = Math.max(...valid.map((s) => s.time));
  if (latest > now + CLOCK_SKEW_MS) throw new AqiError('資料發布時間在未來');
  if (latest < now - AIR.expireAfterHours * 3_600_000) {
    throw new AqiError(`資料發布時間已超過 ${AIR.expireAfterHours} 小時`);
  }

  // 只留最新一批，否則較舊的數值會被標成 publishedAt 的時間。同站重複且數值不同時無從判斷，整站不用。
  const current = valid.filter((s) => s.time === latest);
  const stations = current.filter(
    (s, i) => current.findIndex((x) => x.id === s.id) === i && current.every((x) => x.id !== s.id || x.aqi === s.aqi),
  );
  for (const [county, min] of Object.entries(MIN_VALID_STATIONS)) {
    const count = stations.filter((s) => s.county === county).length;
    if (count < min) throw new AqiError(`${county}有效測站只有 ${count} 站，至少需要 ${min} 站`);
  }

  return {
    publishedAt: toTaipeiIso(latest),
    stations: stations.map(({ id, name, lat, lng, aqi }) => ({ id, name, lat, lng, aqi })),
  };
}
