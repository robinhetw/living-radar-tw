/**
 * 排除 OSM 標錯類別的店家。只在產生資料時使用，不會進到網頁。
 * 只列名稱足以判斷的；看不出賣什麼的店照 OSM 的分類，因此仍可能有少數漏網。
 */

/** 標成超市，但不以賣食品為主：居家修繕、家具、五金、3C、藥妝、生活百貨、服飾禮品與運動。 */
export const NON_FOOD_SHOP =
  /特力|IKEA|宜家|家具|傢俱|沙發|床墊|全國電子|燦坤|順發3C|(?<!食品)五金(行|$)|屈臣氏|康是美|寶雅|小北百貨|萬家福|生活工場|無印良品|思夢樂|禮贈品|免洗餐具|SPA$|體育館|Bike|紅粧行/i;

/** 標成酒吧，但名稱是小吃、水果、烘焙或洋酒零售。夜市裡的攤販由夜市本身代表，不另外算娛樂場所。 */
export const FOOD_STALL = /滷味|水果|粉圓|蛋糕|烘焙|麵包|冰淇淋|拉麵|清茶館|洋酒$/;

/** 名稱是否與類別明顯不符。kind 為 OSM 擷取階段的類別。 */
export function isMislabelled(kind: string, name: string): boolean {
  if (kind === 'supermarket') return NON_FOOD_SHOP.test(name);
  if (kind === 'nightlife') return FOOD_STALL.test(name);
  return false;
}
