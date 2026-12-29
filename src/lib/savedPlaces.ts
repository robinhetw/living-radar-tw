/** 常用地點，只存在這個瀏覽器的 localStorage。最近使用的排在前面。 */
import { cleanText } from './geocode.ts';
import { inBbox, roundPosition, type LatLng } from './geo.ts';

export interface SavedPlace extends LatLng {
  name: string;
}

export const MAX_SAVED = 20;
/** robinhetw.github.io 與其他專案共用儲存空間，鍵值要能辨識。格式改變時更新版本。 */
export const SAVED_KEY = 'living-radar-tw:saved-places:v1';

const isSame = (a: LatLng, b: LatLng) => a.lat === b.lat && a.lng === b.lng;

export function findSaved(places: readonly SavedPlace[], position: LatLng): SavedPlace | undefined {
  const rounded = roundPosition(position);
  return places.find((place) => isSame(place, rounded));
}

/** 儲存內容可能損壞或被改過：不合格的略過，不拋例外。 */
export function parseSaved(text: string | null): SavedPlace[] {
  let data: unknown;
  try {
    data = JSON.parse(text ?? '[]');
  } catch {
    return [];
  }
  const places: SavedPlace[] = [];
  for (const value of Array.isArray(data) ? data : []) {
    const { lat, lng, name } = (value ?? {}) as Record<string, unknown>;
    if (typeof lat !== 'number' || typeof lng !== 'number' || !inBbox({ lat, lng })) continue;
    const place = { ...roundPosition({ lat, lng }), name: cleanText(name) };
    if (place.name && !findSaved(places, place) && places.length < MAX_SAVED) places.push(place);
  }
  return places;
}

/** 新增、改名或標記為剛用過：都放到最前面。已滿時不新增，回傳 null。 */
export function putFirst(places: readonly SavedPlace[], place: SavedPlace): SavedPlace[] | null {
  const others = without(places, place);
  return others.length < MAX_SAVED ? [{ ...roundPosition(place), name: cleanText(place.name) }, ...others] : null;
}

export function without(places: readonly SavedPlace[], position: LatLng): SavedPlace[] {
  const rounded = roundPosition(position);
  return places.filter((place) => !isSame(place, rounded));
}

/** 封鎖儲存空間時，讀取 localStorage 本身就會拋出例外。 */
export function readSaved(): SavedPlace[] {
  try {
    return parseSaved(localStorage.getItem(SAVED_KEY));
  } catch {
    return [];
  }
}

/** 回傳是否成功。 */
export function writeSaved(places: readonly SavedPlace[]): boolean {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(places));
    return true;
  } catch {
    return false;
  }
}
