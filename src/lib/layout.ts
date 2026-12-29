/** 需與 styles.css 的抽屜版面斷點一致。 */
export const DRAWER_LAYOUT = window.matchMedia('(max-width: 899.98px)');

export const isDrawerLayout = () => DRAWER_LAYOUT.matches;

/** 主要輸入為滑鼠類裝置；只有這時才能拖曳大頭針（觸控拖曳會與移動地圖衝突）。 */
export const HAS_FINE_POINTER = window.matchMedia('(pointer: fine)').matches;
