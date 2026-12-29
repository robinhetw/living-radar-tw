import { useEffect, useState } from 'react';
import { cleanText } from './geocode.ts';
import type { LatLng } from './geo.ts';
import { MAX_SAVED, putFirst, readSaved, SAVED_KEY, without, writeSaved, type SavedPlace } from './savedPlaces.ts';

const WRITE_FAILED = '無法儲存常用地點：這個瀏覽器停用了網站資料，或儲存空間已滿。';

/** onError 收到要顯示的說明。 */
export function useSavedPlaces(onError: (text: string) => void) {
  const [places, setPlaces] = useState(readSaved);

  // 其他分頁修改後同步；key 為 null 表示全部清除。
  useEffect(() => {
    const sync = ({ key }: StorageEvent) => {
      if (key === SAVED_KEY || key === null) setPlaces(readSaved());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  /** 每次都從儲存空間的最新內容修改，才不會蓋掉其他分頁剛存的地點。 */
  function update(change: (latest: SavedPlace[]) => SavedPlace[] | null): boolean {
    const next = change(readSaved());
    if (next === null) {
      onError(`常用地點最多 ${MAX_SAVED} 個，請先刪除不需要的。`);
      return false;
    }
    if (!writeSaved(next)) {
      onError(WRITE_FAILED);
      return false;
    }
    setPlaces(next);
    return true;
  }

  return {
    places,
    save: (place: SavedPlace) => {
      if (!cleanText(place.name)) {
        onError('還沒儲存，請先輸入名稱。');
        return false;
      }
      return update((latest) => putFirst(latest, place));
    },
    remove: (position: LatLng) => update((latest) => without(latest, position)),
  };
}
