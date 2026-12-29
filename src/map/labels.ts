import type { StyleSpecification } from 'maplibre-gl';

/**
 * 不採用 name:zh：依雙北與鄰近地區的實際圖磚，它可能是簡體或繁簡並列，也常與現場名稱不同。
 * 台灣地區的 name 幾乎都是繁體中文。
 */
const CHINESE_NAME = [
  ['get', 'name:zh-Hant'],
  ['get', 'name'],
];

/** 運算式內所有 ['get', 欄位] 的欄位名稱。 */
function fieldsOf(expression: unknown): unknown[] {
  if (!Array.isArray(expression)) return [];
  return expression[0] === 'get' ? [expression[1]] : expression.flatMap(fieldsOf);
}

function preferChinese(expression: unknown): unknown {
  // MapLibre 規定 zoom 只能出現在最外層的 step，不能包進 coalesce，所以改寫每一段的輸出。
  if (Array.isArray(expression) && expression[0] === 'step') {
    return expression.map((part, i) => (i >= 2 && i % 2 === 0 ? preferChinese(part) : part));
  }
  return ['coalesce', ...CHINESE_NAME, expression];
}

/** 地名只顯示中文；沒有中文時沿用底圖原本的寫法。道路編號、門牌等非名稱欄位不變。 */
export function withChineseLabels(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) => {
      if (layer.type !== 'symbol') return layer;
      const text: unknown = layer.layout?.['text-field'];
      const fields = fieldsOf(text);
      const isName = fields.length > 0 && fields.every((f) => /^name/.test(String(f)));
      if (!isName) return layer;
      return { ...layer, layout: { ...layer.layout, 'text-field': preferChinese(text) } } as typeof layer;
    }),
  };
}
