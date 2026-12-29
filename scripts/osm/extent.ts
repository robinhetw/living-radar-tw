import { BBOX, METERS_PER_DEG_LAT, METERS_PER_DEG_LNG } from '../../src/config/scoring.ts';
import type { LatLng } from '../../src/lib/geo.ts';

/** 切割範圍比 BBOX 外擴的距離；須大於 500m 掃描半徑，邊界上的點才算得完整。 */
const MARGIN_M = 1_200;

export const EXTENT = {
  minLat: BBOX.minLat - MARGIN_M / METERS_PER_DEG_LAT,
  maxLat: BBOX.maxLat + MARGIN_M / METERS_PER_DEG_LAT,
  minLng: BBOX.minLng - MARGIN_M / METERS_PER_DEG_LNG,
  maxLng: BBOX.maxLng + MARGIN_M / METERS_PER_DEG_LNG,
};

export const inExtent = ({ lat, lng }: LatLng) =>
  lat >= EXTENT.minLat && lat <= EXTENT.maxLat && lng >= EXTENT.minLng && lng <= EXTENT.maxLng;

/** osmium extract --bbox 的格式：左,下,右,上。 */
export const extentArgument = () =>
  [EXTENT.minLng, EXTENT.minLat, EXTENT.maxLng, EXTENT.maxLat].map((v) => v.toFixed(6)).join(',');
