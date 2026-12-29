import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { BASEMAP_ORIGINS } from './src/config/basemaps.ts';
import { GEOCODER_ENABLED, GEOCODER_ORIGIN } from './src/config/geocoder.ts';

/**
 * 正式建置的 CSP。GitHub Pages 不能設定回應標頭，所以用 <meta>；
 * frame-ancestors、report-uri 與 sandbox 在 <meta> 無效，因此不列。
 */
const CSP = {
  'default-src': ["'none'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  // MapLibre 以 fetch 下載圖示與點陣圖磚，再轉成 blob: 或 data: 圖片，不需要開放圖磚主機。
  'img-src': ["'self'", 'data:', 'blob:'],
  'connect-src': ["'self'", ...BASEMAP_ORIGINS, ...(GEOCODER_ENABLED ? [GEOCODER_ORIGIN] : [])],
  'worker-src': ["'self'", 'blob:'],
  'child-src': ["'self'", 'blob:'],
  // 沒有這一行時，iframe 會沿用 child-src。
  'frame-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
};

/** 只在建置時加入：開發伺服器的熱更新需要行內 script 與 WebSocket。 */
function cspMeta(): Plugin {
  const content = Object.entries(CSP)
    .map(([directive, sources]) => [directive, ...sources].join(' '))
    .join('; ');
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  base: '/living-radar-tw/',
  plugins: [react(), cspMeta()],
});
