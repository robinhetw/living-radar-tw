/**
 * 體積預算檢查：dist 內 JS、CSS、HTML 與資料檔的 gzip 總和不得超過 810KB。
 * 全部計入，包含延後載入的地圖與圖表。請先執行 npm run build。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST = 'dist';
const BUDGET_BYTES = 810 * 1000;
const COUNTED = new Set(['.html', '.js', '.mjs', '.css', '.json', '.geojson', '.bin', '.svg']);

const files = readdirSync(DIST, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && COUNTED.has(extname(entry.name)))
  .map((entry) => {
    const path = join(entry.parentPath, entry.name);
    return { path, bytes: gzipSync(readFileSync(path), { level: 9 }).length };
  })
  .sort((a, b) => b.bytes - a.bytes);

const total = files.reduce((sum, file) => sum + file.bytes, 0);
const kb = (bytes: number) => `${(bytes / 1000).toFixed(1)} KB`.padStart(10);

for (const { path, bytes } of files) console.log(kb(bytes), path);
console.log(kb(total), `合計（預算 ${kb(BUDGET_BYTES).trim()} gzipped）`);

if (files.length === 0) {
  console.error('dist 是空的，請先執行 npm run build。');
  process.exitCode = 1;
} else if (total > BUDGET_BYTES) {
  console.error(`超出預算 ${kb(total - BUDGET_BYTES).trim()}`);
  process.exitCode = 1;
}
