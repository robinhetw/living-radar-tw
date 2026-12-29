export type VisibilitySource = Pick<
  Document,
  'visibilityState' | 'addEventListener' | 'removeEventListener'
>;

/**
 * 只在分頁可見時計時的逾時。背景分頁沒有動畫影格，MapLibre 不會載入任何東西，不能算逾時。
 * 再次可見時重新計滿，不接續剩餘時間，否則可能來不及畫出第一個影格就逾時。
 */
export function createVisibleTimeout(
  onTimeout: () => void,
  ms: number,
  source: VisibilitySource = document,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;

  function update(): void {
    clearTimeout(timer);
    if (!running || source.visibilityState !== 'visible') return;
    timer = setTimeout(() => {
      running = false;
      onTimeout();
    }, ms);
  }

  source.addEventListener('visibilitychange', update);
  return {
    restart(): void {
      running = true;
      update();
    },
    stop(): void {
      running = false;
      update();
    },
    destroy(): void {
      running = false;
      update();
      source.removeEventListener('visibilitychange', update);
    },
  };
}
