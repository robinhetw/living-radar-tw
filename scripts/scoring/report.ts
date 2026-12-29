/**
 * 列出各軸的分數分布與測點分數。
 * 用法：npm run scores -- [--save 檔案] [--against 檔案] [--point 名稱,緯度,經度]
 *
 * --save 把結果存成 JSON，--against 與先前存的結果並列。
 * --point 加入其他測點，只印在畫面上，不會存檔。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { AXES, type AxisId } from '../../src/config/axes.ts';
import { CALIBRATION_POINTS } from '../../src/config/scoring.ts';
import { createEvaluator } from '../../src/engine/evaluate.ts';
import { loadDataset } from '../../src/engine/load.ts';
import type { Scores } from '../../src/engine/types.ts';
import { distribution, isNeighborhood, sampleAll, type Distribution } from './sample.ts';

interface Report {
  /** OSM 資料日期；兩份結果的日期不同時，差異有一部分來自資料。 */
  osm: string;
  groups: Record<string, Partial<Record<AxisId, Distribution>>>;
  points: Record<string, Scores>;
}

const { values } = parseArgs({
  options: { save: { type: 'string' }, against: { type: 'string' }, point: { type: 'string', multiple: true } },
});
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as unknown;
const dataset = await loadDataset(async (file) => read(`public/data/${file}`), new Date());
const evaluate = createEvaluator(dataset);

const all = sampleAll(dataset);
const neighborhood = all.filter(isNeighborhood);
const groups = {
  生活圈: neighborhood,
  '生活圈（台北市）': neighborhood.filter((s) => s.city === '台北市'),
  '生活圈（新北市）': neighborhood.filter((s) => s.city === '新北市'),
  有公車站或便利商店: all,
};

function scoresAt(lat: number, lng: number): Scores {
  const { evaluation } = evaluate({ lat, lng }, [], false);
  if (evaluation.status !== 'ok') throw new Error(`${lat}, ${lng} 不在雙北`);
  return evaluation.scores;
}

const report: Report = {
  osm: (read('public/data/osm.json') as { sourceTimestamp: string }).sourceTimestamp,
  groups: Object.fromEntries(
    Object.entries(groups).map(([name, samples]) => [
      name,
      Object.fromEntries(AXES.flatMap(({ id }) => {
        const result = distribution(samples, id);
        return result ? [[id, result]] : [];
      })),
    ]),
  ),
  points: Object.fromEntries(CALIBRATION_POINTS.map(({ name, lat, lng }) => [name, scoresAt(lat, lng)])),
};
if (values.save) writeFileSync(values.save, `${JSON.stringify(report, null, 1)}\n`);

for (const text of values.point ?? []) {
  const [name, lat, lng] = text.split(',');
  report.points[name!] = scoresAt(Number(lat), Number(lng));
}

const before = values.against ? (read(values.against) as Report) : null;
const pair = (old: number | null | undefined, now: number | null | undefined, unit = '') =>
  `${before ? `${old ?? '--'}${old == null ? '' : unit} → ` : ''}${now ?? '--'}${now == null ? '' : unit}`;

console.log(`OSM 資料：${before ? `${before.osm} → ` : ''}${report.osm}`);
for (const [name, axes] of Object.entries(report.groups)) {
  console.log(`\n${name}（${groups[name as keyof typeof groups].length} 點）`);
  for (const { id, shortName } of AXES) {
    const now = axes[id];
    if (!now) continue;
    const old = before?.groups[name]?.[id];
    console.log(
      `  ${shortName}  中位數 ${pair(old?.median, now.median)}｜80 分以上 ${pair(old?.atLeast80, now.atLeast80, '%')}` +
        `｜100 分 ${pair(old?.perfect, now.perfect, '%')}｜每 10 分 ${now.bands.map(Math.round).join(' ')}`,
    );
  }
}
console.log('\n測點');
for (const [name, scores] of Object.entries(report.points)) {
  const old = before?.points[name];
  console.log(`  ${name}  ${AXES.map(({ id, shortName }) => `${shortName} ${pair(old?.[id], scores[id])}`).join('｜')}`);
}
