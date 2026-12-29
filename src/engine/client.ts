import { POINT_IDS, type PointId } from '../config/axes.ts';
import type { District } from '../config/districts.ts';
import { roundPosition, type LatLng } from '../lib/geo.ts';
import type { EngineMessage, Locate, Query } from './types.ts';

type Result = Extract<EngineMessage, { type: 'result' }>;

interface Handlers {
  onFacilities(message: Pick<Extract<EngineMessage, { type: 'facilities' }>, 'facilities' | 'roads'>): void;
  /** isCommitted：這是最近一次完整查詢的結果，不是拖曳中的分數。 */
  onResult(result: Result, isCommitted: boolean): void;
  onError(): void;
}

export interface Engine {
  query(request: Omit<Query, 'type' | 'seq'>): void;
  /** 位置所在的行政區，順序同輸入；資料無法載入時拋出例外。 */
  locate(positions: LatLng[]): Promise<(District | null)[]>;
  dispose(): void;
}

interface Slot {
  busy: boolean;
  waiting: Query | null;
  /** 最近一次完整查詢（點擊或放開大頭針）；更早的回覆一律忽略。 */
  committedSeq: number;
}

/**
 * 每個地點同時最多一筆查詢在 Worker 內，等待中的只保留最新一筆，
 * 因此快速拖曳不會在 Worker 堆積訊息。
 */
export function createEngine(handlers: Handlers): Engine {
  const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
  const slots = Object.fromEntries(
    POINT_IDS.map((id) => [id, { busy: false, waiting: null, committedSeq: 0 }]),
  ) as unknown as Record<PointId, Slot>;
  const located = new Map<
    number,
    { resolve: (districts: (District | null)[]) => void; reject: (error: Error) => void }
  >();
  let hasFailed = false;
  let seq = 0;

  function fail(): void {
    hasFailed = true;
    for (const { reject } of located.values()) reject(new Error('Engine failed'));
    located.clear();
    handlers.onError();
  }

  function send(slot: Slot, query: Query): void {
    slot.busy = true;
    worker.postMessage(query);
  }

  worker.onmessage = ({ data }: MessageEvent<EngineMessage>) => {
    if (data.type === 'facilities') {
      handlers.onFacilities(data);
      return;
    }
    if (data.type === 'error') {
      fail();
      return;
    }
    if (data.type === 'located') {
      located.get(data.id)?.resolve(data.districts);
      located.delete(data.id);
      return;
    }
    const slot = slots[data.point];
    slot.busy = false;
    if (slot.waiting) {
      send(slot, slot.waiting);
      slot.waiting = null;
    }
    if (data.seq >= slot.committedSeq) handlers.onResult(data, data.seq === slot.committedSeq);
  };
  worker.onerror = fail;

  return {
    query(request) {
      const position = roundPosition(request.position);
      const query: Query = { type: 'query', seq: ++seq, ...request, position };
      const slot = slots[request.point];
      if (request.withDetail) slot.committedSeq = query.seq;
      if (slot.busy) slot.waiting = query;
      else send(slot, query);
    },
    locate(positions) {
      if (hasFailed) return Promise.reject(new Error('Engine failed'));
      const message: Locate = { type: 'locate', id: ++seq, positions };
      return new Promise((resolve, reject) => {
        located.set(message.id, { resolve, reject });
        worker.postMessage(message);
      });
    },
    dispose: () => worker.terminate(),
  };
}
