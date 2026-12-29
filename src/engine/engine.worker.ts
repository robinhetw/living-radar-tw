import { createEvaluator } from './evaluate.ts';
import { loadDataset } from './load.ts';
import type { EngineMessage, Query } from './types.ts';

// tsconfig 使用 DOM 型別，這裡只補上 Worker 需要的部分。
const scope = self as unknown as {
  postMessage(message: EngineMessage): void;
  onmessage: ((event: MessageEvent<Query>) => void) | null;
};

const FETCH_TIMEOUT_MS = 20_000;

async function readJson(file: string): Promise<unknown> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${file}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

const ready = loadDataset(readJson, new Date()).then((dataset) => {
  scope.postMessage({ type: 'facilities', facilities: dataset.facilities, roads: dataset.roads });
  return createEvaluator(dataset);
});
// Worker 內未處理的 Promise 錯誤不會觸發頁面端的 onerror，要自行通知。
ready.catch((error: unknown) => {
  console.error('[data]', error);
  scope.postMessage({ type: 'error' });
});

// 必須同步設定，載入期間送來的查詢才不會遺失；回覆順序與查詢順序相同。
scope.onmessage = ({ data }) => {
  void ready.then(
    (evaluate) => {
      const { seq, point, position } = data;
      const result = evaluate(position, data.failedSources, data.withDetail);
      scope.postMessage({ type: 'result', seq, point, position, ...result });
    },
    () => undefined,
  );
};
