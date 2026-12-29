interface Size {
  width: number;
  height: number;
}

/** 大頭針高 48px、寬 44px，尖端是所選位置；下方留一點空間，尖端才不會貼著邊緣。 */
const PIN = { halfWidth: 22, height: 48, below: 8 };

/** 尖端在 (x, y) 的大頭針是否完整落在地圖內。地圖很矮時放寬上方，否則置中也不符合。 */
export function pinFits({ x, y }: { x: number; y: number }, { width, height }: Size): boolean {
  return (
    x >= PIN.halfWidth &&
    x <= width - PIN.halfWidth &&
    y >= Math.min(PIN.height, height / 2) &&
    y <= height - PIN.below
  );
}
