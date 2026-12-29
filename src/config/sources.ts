import { AXIS_KINDS, KIND_SOURCE, type FacilityAxis, type SourceId } from '../engine/types.ts';
import { AXES, type AxisId } from './axes.ts';

/** 尚未接入的來源：不下載檔案，相關的軸顯示「資料缺漏」。接入後從這裡移除，畫面上的說明會跟著更新。 */
export const PENDING_SOURCES: readonly SourceId[] = ['air'];

function axisSources(axis: AxisId): SourceId[] {
  if (axis === 'air') return ['air'];
  if (axis === 'disaster') return ['hazard'];
  return AXIS_KINDS[axis satisfies FacilityAxis].map((kind) => KIND_SOURCE[kind]);
}

/** 因來源尚未接入而無法計分的軸。 */
export const PENDING_AXES = AXES.filter(({ id }) =>
  axisSources(id).some((source) => PENDING_SOURCES.includes(source)),
);
