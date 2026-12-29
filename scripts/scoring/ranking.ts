/**
 * 產生 public/data/ranking.json：雙北生活圈取樣點的各軸分數分布，網站用來顯示相對排名。
 * 由 npm run data 在資料檔之後執行。只改公式時，也要重跑 npm run ranking，否則測試會失敗。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { AXES } from '../../src/config/axes.ts';
import type { RankingFile } from '../../src/engine/files.ts';
import { loadDataset, type Dataset } from '../../src/engine/load.ts';
import { isNeighborhood, sampleAll } from './sample.ts';

const DIR = process.env.DATA_OUT ?? 'public/data';

export function buildRanking(dataset: Dataset): RankingFile {
  const samples = sampleAll(dataset).filter(isNeighborhood);
  if (samples.length === 0) throw new Error('沒有任何取樣點，請先確認資料檔');
  return Object.fromEntries(
    AXES.flatMap(({ id }) => {
      const counts = Array<number>(101).fill(0);
      for (const { scores } of samples) if (scores[id] !== null) counts[scores[id]]!++;
      return counts.some((n) => n > 0) ? [[id, counts]] : [];
    }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dataset = await loadDataset(
    async (file) => JSON.parse(readFileSync(`${DIR}/${file}`, 'utf8')) as unknown,
    new Date(),
  );
  const ranking = buildRanking(dataset);
  writeFileSync(`${DIR}/ranking.json`, `${JSON.stringify(ranking)}\n`);
  console.log(`ranking.json：${Object.keys(ranking).join('、')}`);
}
