// 用法：node --env-file=.env data-prep/scripts/verify-tdx.mjs
const id = process.env.TDX_CLIENT_ID?.trim(), secret = process.env.TDX_CLIENT_SECRET?.trim();
if (!id || !secret) { console.log('TDX: 失敗（未填金鑰）'); process.exit(1); }
const redact = (s) => String(s).replaceAll(id, '***').replaceAll(secret, '***');
const base = 'https://tdx.transportdata.tw';
try {
  const t = await fetch(`${base}/auth/realms/TDXConnect/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
    signal: AbortSignal.timeout(60000),
  });
  if (!t.ok) throw new Error(`token HTTP ${t.status}：${(await t.text()).slice(0, 200)}`);
  const { access_token } = await t.json();
  if (!access_token) throw new Error('回應沒有 access_token');
  console.log('TDX token: 成功');
  const r = await fetch(`${base}/api/basic/v2/Rail/Metro/Station/TRTC?$top=1&$format=JSON`, {
    headers: { authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw new Error(`站點 HTTP ${r.status}`);
  const rows = await r.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error('站點回應為空');
  console.log(`TDX 北捷站點: 成功（${rows[0].StationName?.Zh_tw}）`);
} catch (e) {
  console.log('TDX: 失敗 -', redact(e.message), redact(e.cause?.code ?? ''));
  process.exitCode = 1;
}
