/**
 * 更新 AQI 靜態檔。驗證全部通過才會覆寫輸出檔；失敗時保留舊檔並以代碼 1 結束。
 *
 * 本機：node --env-file=.env --experimental-strip-types scripts/aqi/update.ts
 * 可加一個參數指定輸出路徑，預設為 public/data/aqi.json。
 */
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { AqiError, buildAqi, download, errorCode, type AqiFile } from './aqi.ts';

const DEFAULT_OUT = 'public/data/aqi.json';
const ATTEMPTS = 3;

/** 先寫同資料夾的暫存檔再改名，讀取端不會看到寫到一半的內容。 */
export function writeAtomic(path: string, text: string): void {
  const temp = `${path}.${process.pid}.tmp`;
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(temp, text, { flag: 'wx', flush: true });
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

export interface Options {
  key: string | undefined;
  out: string;
  endpoint?: string;
  retryDelayMs?: number;
}

export async function update({ key, out, endpoint, retryDelayMs = 5_000 }: Options): Promise<AqiFile> {
  if (!key) throw new AqiError('未設定環境變數 MOENV_API_KEY');
  if (!/^[\x21-\x7e]{8,200}$/.test(key)) throw new AqiError('MOENV_API_KEY 格式不正確（含空白、換行或長度不符）');
  for (let attempt = 1; ; attempt++) {
    try {
      const result = buildAqi(await download(key, { endpoint }));
      writeAtomic(out, `${JSON.stringify(result)}\n`);
      return result;
    } catch (error) {
      if (attempt >= ATTEMPTS || !(error instanceof AqiError) || !error.retryable) throw error;
      await sleep(retryDelayMs * attempt);
    }
  }
}

/** 執行並回傳結束代碼。非預期的錯誤只印錯誤碼，因為 message 可能含有 URL。 */
export async function run(options: Options): Promise<number> {
  try {
    const { publishedAt, stations } = await update(options);
    console.log(`AQI 已更新：${stations.length} 站，發布時間 ${publishedAt}`);
    return 0;
  } catch (error) {
    console.error(`AQI 未更新：${error instanceof AqiError ? error.message : `非預期錯誤（${errorCode(error)}）`}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await run({ key: process.env.MOENV_API_KEY, out: process.argv[2] ?? DEFAULT_OUT });
}
