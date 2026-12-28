// 用法：node --env-file=.env data-prep/scripts/verify-moenv.mjs
const key = process.env.MOENV_API_KEY;
if (!key) { console.log('MOENV: 失敗（未填金鑰）'); process.exit(1); }
const redact = (s) => String(s).replaceAll(key, '***').replace(/api_key=[^&\s"']*/gi, 'api_key=***');
try {
  const res = await fetch(`https://data.moenv.gov.tw/api/v2/aqx_p_432?format=JSON&limit=1000&api_key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(60000) });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`HTTP ${res.status}，非 JSON 回應：${text.slice(0, 200)}`); }
  const rows = Array.isArray(body) ? body : body.records;
  if (!res.ok || !Array.isArray(rows)) throw new Error(`HTTP ${res.status}：${text.slice(0, 200)}`);
  const count = (c) => rows.filter((r) => r.county === c).length;
  const tp = count('臺北市'), nt = count('新北市');
  console.log(`MOENV: ${tp && nt ? '成功' : '失敗'}（全部 ${rows.length} 站，臺北市 ${tp}，新北市 ${nt}）`);
  if (!tp || !nt) process.exitCode = 1;
} catch (e) {
  console.log('MOENV: 失敗 -', redact(e.message), redact(e.cause?.code ?? ''));
  process.exitCode = 1;
}
