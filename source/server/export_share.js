

// Only when Share link is pressed. tools/tree_server.py's share_code is the same.
const POST_URL = 'https://pobb.in/pob/', LINK = 'https://pobb.in/';

async function share(code, fetch) {
  code = String(code || '').trim();
  if (!/^[A-Za-z0-9_=-]{100,1000000}$/.test(code)) return { ok: false, error: 'that is not a build code' };
  let r, text;
  try {
    r = await fetch(POST_URL, { method: 'POST', body: code, signal: AbortSignal.timeout(30000),
      headers: { 'User-Agent': 'Path of Exile Character Builder', 'Content-Type': 'application/x-www-form-urlencoded' } });
    text = (await r.text()).trim();
  } catch { return { ok: false, error: 'pobb.in did not answer' }; }
  if (!r.ok) return { ok: false, error: `pobb.in did not take it (${r.status})` };
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(text)) return { ok: false, error: 'pobb.in gave no link back' };
  return { ok: true, link: LINK + text };
}
module.exports = { share };
