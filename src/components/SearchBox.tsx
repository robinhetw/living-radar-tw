import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { PointId } from '../config/axes';
import { MAX_QUERY_LENGTH } from '../config/geocoder';
import type { LatLng } from '../lib/geo';
import {
  GeocodeError,
  searchPlaces,
  type GeocodeFailure,
  type Place,
  type SearchOutcome,
  type SearchServices,
} from '../lib/geocode';
import { nominatim } from '../lib/nominatim';

const FAILURE_TEXT: Record<GeocodeFailure, string> = {
  busy: '搜尋服務目前太忙，請過幾分鐘再試。',
  timeout: '等了 10 秒還沒有回應，請稍後再試。',
  network: '連不上搜尋服務，請檢查網路後再試。',
  invalid: '搜尋服務的回應有問題，請稍後再試。',
  district: '本站的行政區資料沒有載入，暫時無法搜尋。請重新整理頁面。',
};

type State = { status: 'searching' } | { status: 'failed'; reason: GeocodeFailure } | SearchOutcome;

function message(state: State): string {
  switch (state.status) {
    case 'searching':
      return '搜尋中…';
    case 'failed':
      return FAILURE_TEXT[state.reason];
    case 'none':
      return '找不到這個地點。可以換個寫法，或只輸入路名。';
    case 'outside':
      return '找到的地點都不在雙北範圍內，本站只支援台北市與新北市。如果要找的地點在雙北，請加上行政區再搜尋。';
    case 'found':
      if (state.match === 'road') return '找不到這個門牌，以下是路段位置';
      if (state.match === 'similar') return '沒有完全相符的地點，以下是相近的結果';
      return `找到 ${state.places.length} 個地點`;
  }
}

type Props = {
  activePoint: PointId;
  points: Record<PointId, LatLng>;
  locate: SearchServices['locate'];
  onPick: (place: Place) => void;
  onSearchingChange: (isSearching: boolean) => void;
};

/** 只在送出時查詢；Nominatim 的規範不允許逐字自動完成。 */
export default function SearchBox({ activePoint, points, locate, onPick, onSearchingChange }: Props) {
  const [state, setState] = useState<State | null>(null);
  const pending = useRef<{ text: string; controller: AbortController } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  useEffect(() => () => pending.current?.controller.abort(), []);

  const isSearching = state?.status === 'searching';
  useEffect(() => onSearchingChange(isSearching), [isSearching, onSearchingChange]);

  // 改用其他方式選了地點，搜尋結果就收起來，不繼續蓋住地圖。
  useEffect(() => setState((prev) => (prev?.status === 'searching' ? prev : null)), [points]);

  function close() {
    pending.current?.controller.abort();
    pending.current = null;
    setState(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const text = inputRef.current!.value.trim();
    if (!text || text === pending.current?.text) return;
    close();
    const controller = new AbortController();
    pending.current = { text, controller };
    setState({ status: 'searching' });
    let next: State;
    try {
      next = await searchPlaces(text, { search: nominatim.search, locate }, controller.signal);
    } catch (error) {
      next = { status: 'failed', reason: error instanceof GeocodeError ? error.reason : 'invalid' };
    }
    if (controller.signal.aborted) return;
    pending.current = null;
    setState(next);
  }

  /** 結果收起後，焦點回到輸入框。 */
  function dismiss() {
    close();
    inputRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent) {
    // 輸入法選字時的 Esc 只關閉選字視窗。
    if (event.key !== 'Escape' || event.nativeEvent.isComposing || !state) return;
    dismiss();
  }

  function pick(place: Place) {
    close();
    // 按鈕消失後焦點不能遺失；不放回輸入框，手機才不會再跳出鍵盤。
    submitRef.current?.focus();
    onPick(place);
  }

  return (
    <search className="search" onKeyDown={handleKeyDown}>
      <form onSubmit={submit}>
        <input
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={MAX_QUERY_LENGTH}
          aria-label="搜尋地址或地標"
          aria-describedby="search-privacy"
          placeholder="輸入地址或地標，例如 大安區復興南路一段 390 號"
        />
        <button ref={submitRef} type="submit" className="button">
          搜尋
        </button>
      </form>
      <p role="status" className="visually-hidden">
        {state && message(state)}
      </p>
      <div className={state ? 'search-panel is-open' : 'search-panel'}>
        {state && (
          <div className="search-status">
            <p aria-hidden="true">{message(state)}</p>
            <button type="button" className="button" aria-label="關閉搜尋結果" onClick={dismiss}>
              ✕
            </button>
          </div>
        )}
        {state?.status === 'found' && (
          <>
            <ul aria-label={`搜尋結果，選擇後設為地點 ${activePoint}`}>
              {state.places.map((place) => (
                <li key={`${place.city}${place.name} ${place.road}`}>
                  <button type="button" onClick={() => pick(place)}>
                    {place.city}
                    {place.name}
                    {place.road && <span className="muted">{place.road}</span>}
                  </button>
                </li>
              ))}
            </ul>
            <p className="muted">
              選擇後設為地點 {activePoint}。
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
                © OpenStreetMap contributors
              </a>
            </p>
          </>
        )}
        <p id="search-privacy" className="muted">
          按下搜尋後，輸入的文字會傳到 OpenStreetMap 查詢。
        </p>
      </div>
    </search>
  );
}
