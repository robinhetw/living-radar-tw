/**
 * build-osm.yml 使用的指令：
 *   build.ts extent                                      印出 osmium extract 的 bbox
 *   build.ts build <geojsonseq> <輸出資料夾> <來源時間>    產生並驗證 osm.json、osm-meta.json
 *   build.ts verify <資料夾>                              發布前重新驗證兩個檔案
 *   build.ts compare <新資料夾> <已發布資料夾>             印出 changed 或 unchanged
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { isDeepStrictEqual } from 'node:util';
import { extentArgument } from './extent.ts';
import { normalize, type Feature } from './normalize.ts';
import { countNameOnly, parseFilters } from './osmium-filter.ts';
import { describe, isUnchanged, verifyNameOnly, type OsmFile } from './output.ts';

async function* readFeatures(path: string): AsyncGenerator<Feature> {
  let lineNumber = 0;
  for await (const line of createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity })) {
    lineNumber++;
    // RFC 8142 的紀錄分隔字元。
    const text = line.replace(/^\x1e/, '').trim();
    if (text === '') continue;
    try {
      yield JSON.parse(text) as Feature;
    } catch {
      throw new Error(`第 ${lineNumber} 行不是合法的 JSON`);
    }
  }
}

async function build(input: string, outDir: string, sourceTimestamp: string): Promise<void> {
  const nameOnly = countNameOnly(parseFilters(readFileSync(new URL('./filters.txt', import.meta.url), 'utf8')));
  async function* features() {
    for await (const feature of readFeatures(input)) {
      nameOnly.see(feature.id, feature.properties);
      yield feature;
    }
  }
  const file: OsmFile = {
    generatedAt: new Date().toISOString(),
    sourceTimestamp,
    points: await normalize(features()),
  };
  const text = `${JSON.stringify(file)}\n`;
  const meta = describe(text);
  verifyNameOnly(nameOnly.counts);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'osm.json'), text);
  writeFileSync(join(outDir, 'osm-meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  console.log(JSON.stringify({ bytes: meta.bytes, counts: meta.counts, nameOnly: nameOnly.counts }));
}

function verifyDirectory(dir: string): void {
  const meta: unknown = JSON.parse(readFileSync(join(dir, 'osm-meta.json'), 'utf8'));
  const expected = describe(readFileSync(join(dir, 'osm.json'), 'utf8'));
  if (!isDeepStrictEqual(meta, expected)) throw new Error('osm-meta.json 與 osm.json 不一致');
  console.log(JSON.stringify(expected.counts));
}

function compare(next: string, published: string): void {
  const paths = (dir: string) => ['osm.json', 'osm-meta.json'].map((name) => join(dir, name));
  const unchanged = isUnchanged(
    paths(next).map((path) => readFileSync(path, 'utf8')),
    paths(published).map((path) => (existsSync(path) ? readFileSync(path, 'utf8') : null)),
  );
  console.log(unchanged ? 'unchanged' : 'changed');
}

const [command, ...args] = process.argv.slice(2);
if (command === 'extent' && args.length === 0) console.log(extentArgument());
else if (command === 'build' && args.length === 3) await build(args[0]!, args[1]!, args[2]!);
else if (command === 'verify' && args.length === 1) verifyDirectory(args[0]!);
else if (command === 'compare' && args.length === 2) compare(args[0]!, args[1]!);
else {
  console.error('用法：build.ts extent | build <geojsonseq> <輸出資料夾> <來源時間> | verify <資料夾> | compare <新資料夾> <已發布資料夾>');
  process.exitCode = 2;
}
