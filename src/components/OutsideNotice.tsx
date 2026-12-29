import { OUTSIDE_TEXT } from '../config/axes';

export default function OutsideNotice() {
  return (
    <section className="card outside-notice">
      <h2>{OUTSIDE_TEXT}</h2>
      <p>這個位置不在支援範圍內，因此不顯示分數。請在地圖上改選雙北的地點。</p>
    </section>
  );
}
