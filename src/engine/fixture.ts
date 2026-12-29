/** 測試用的小型資料：一個台北車站附近的點，周圍各放幾個設施。 */
import { offsetM, type LatLng } from '../lib/geo.ts';
import { encodeCell, GRID_COLS, GRID_ROWS } from '../lib/grid.ts';
import type { Dataset } from './load.ts';
import type { Facility, Kind } from './types.ts';

export const CENTER: LatLng = { lat: 25.0478, lng: 121.517 };

export function createFixture(): Dataset {
  const facilities: Facility[] = [];
  const add = (kind: Kind, name: string, eastM: number, northM: number) =>
    facilities.push({ id: facilities.length, kind, name, ...offsetM(CENTER, eastM, northM) });
  add('rail', '測試站（北捷、台鐵）', 0, 150);
  add('rail', '測試站（北捷、台鐵）', 0, 90);
  add('rail', '遠處站（台鐵）', 700, 0);
  add('bus', '甲站', 100, 0);
  add('bus', '甲站', 120, 0);
  add('bus', '乙站', 0, -300);
  add('bus', '範圍外的站', 0, -510);
  add('youbike', '丙站', 50, 50);
  add('supermarket', '超市', 200, 0);
  add('convenience', '便利商店', 0, 200);
  add('venue', '酒吧', 0, -250);
  add('venue', '範圍外的酒吧', 0, -350);
  add('gasStation', '加油站', 0, 400);
  const near = add('airStation', '近的測站', 2000, 0) - 1;
  const far = add('airStation', '遠的測站', 9000, 0) - 1;
  const grid = new Uint16Array(GRID_ROWS * GRID_COLS).fill(
    encodeCell({ district: 5, liquefaction: 2, flood: 1, slope: 0 }),
  );
  return {
    facilities,
    // 南北向的道路，兩個端點都離中心很遠，最近的位置在線段中間。
    roads: [
      { road: 'expressway', line: [offsetM(CENTER, 280, -900), offsetM(CENTER, 280, 900)] },
      { road: 'secondary', line: [offsetM(CENTER, 90, -900), offsetM(CENTER, 90, 900)] },
      { road: 'primary', line: [offsetM(CENTER, 350, -900), offsetM(CENTER, 350, 900)] },
    ],
    airStations: new Map([
      [near, { pm25: { avg12: 12, months12: 12, avg36: 13, months36: 35 }, current: null }],
      [far, { pm25: { avg12: 15, months12: 12, avg36: 15, months36: 35 }, current: { aqi: 100, ageHours: 1 } }],
    ]),
    grid,
    rents: Array.from({ length: 41 }, () => ({
      wholeUnit: { percentiles: [1, 2, 3], count: 40 },
      studio: null,
    })),
    ranking: null,
    failedSources: [],
  };
}
