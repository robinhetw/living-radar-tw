/**
 * 部署時把 aqi-data 分支的 aqi.json 放進網站。內容再驗證一次，只寫出需要的欄位；
 * 不合格時不寫檔並以代碼 1 結束，網站會顯示「目前 AQI 尚未提供」。
 *
 * node --experimental-strip-types scripts/aqi/publish.ts <來源> <輸出>
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AIR } from '../../src/config/scoring.ts';
import type { AqiFile } from './aqi.ts';
import { GENERAL_STATIONS } from './stations.ts';
import { writeAtomic } from './update.ts';

const MAX_LENGTH = 20_000;

/** 不合格時為 null。過期的資料網站本來就不顯示，因此也不發布。 */
export function readPublished(text: string, now = Date.now()): AqiFile | null {
  if (text.length > MAX_LENGTH) return null;
  let file: Partial<AqiFile> | null;
  try {
    file = JSON.parse(text) as Partial<AqiFile> | null;
  } catch {
    return null;
  }
  const { publishedAt, stations } = file ?? {};
  if (typeof publishedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/.test(publishedAt)) return null;
  const ageHours = (now - Date.parse(publishedAt)) / 3_600_000;
  if (!(ageHours > -1 && ageHours <= AIR.expireAfterHours)) return null;
  if (!Array.isArray(stations) || stations.length === 0) return null;
  const isValid = stations.every(
    (s) =>
      GENERAL_STATIONS.some(({ id, name }) => id === s?.id && name === s.name) &&
      [s.lat, s.lng, s.aqi].every(Number.isFinite) &&
      s.aqi >= 0 &&
      s.aqi <= 500,
  );
  if (!isValid || new Set(stations.map((s) => s.id)).size !== stations.length) return null;
  return { publishedAt, stations: stations.map(({ id, name, lat, lng, aqi }) => ({ id, name, lat, lng, aqi })) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const file = readPublished(readFileSync(process.argv[2]!, 'utf8'));
  if (file) {
    writeAtomic(process.argv[3]!, `${JSON.stringify(file)}\n`);
    console.log(`放入 ${file.stations.length} 站的 AQI，發布時間 ${file.publishedAt}`);
  } else {
    console.error('aqi.json 不合格或已過期，這次不放入網站。');
    process.exitCode = 1;
  }
}
