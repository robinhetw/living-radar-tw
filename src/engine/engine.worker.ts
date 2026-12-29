import { createEvaluator } from './evaluate.ts';
import { createFakeDataset } from './fakeData.ts';
import type { EngineMessage, Query } from './types.ts';

// tsconfig 使用 DOM 型別，這裡只補上 Worker 需要的部分。
const scope = self as unknown as {
  postMessage(message: EngineMessage): void;
  onmessage: ((event: MessageEvent<Query>) => void) | null;
};

const dataset = createFakeDataset();
const evaluate = createEvaluator(dataset);

// 在此之前送來的查詢會由瀏覽器排隊，不會遺失。
scope.onmessage = ({ data }) => {
  const { seq, point, position } = data;
  const result = evaluate(position, data.failedSources, data.withDetail);
  scope.postMessage({ type: 'result', seq, point, position, ...result });
};

scope.postMessage({ type: 'facilities', facilities: dataset.facilities });
