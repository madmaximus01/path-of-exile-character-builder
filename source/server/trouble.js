// What went wrong while asking a server, in plain words (23 Dec 2026: with GGG's servers down for a patch the pages showed
// "SyntaxError: Unexpected token '<'"). The twin of web/tree/engine/trouble.py.
'use strict';
function trouble(e, who = "GGG's servers") {
  // (a time-out has a number of its own, 23, which was told as "would not answer (error 23)")
  const own = +(e && e.code), code = (own >= 400 && own < 600 ? own : 0) || +(String((e && e.message) || '').match(/^HTTP Error (\d+)/) || [])[1] || 0, name = (e && e.name) || '', text = String((e && e.message) || e || '');
  if (code === 429) return `${who} asked for a pause: too many questions in a short time. Try again in a few minutes.`;
  if (code >= 500) return `${who} are down or too busy right now (error ${code}). Try again in a few minutes.`;
  if (code) return `${who} would not answer (error ${code}). Try again later.`;
  if (name === 'TimeoutError' || name === 'AbortError' || /timed? ?out/i.test(text)) return `${who} took too long to answer. Try again.`;
  if (/fetch failed|net::|ERR_|ECONN|ENOTFOUND|EAI_AGAIN|socket/i.test(text)) return `${who} could not be reached. Check your internet connection, then try again.`;
  if (['SyntaxError', 'TypeError', 'RangeError'].includes(name)) return `${who} gave an answer that could not be read. They may be down for a patch: try again later.`;
  if (/^E(PERM|ACCES|BUSY|NOSPC|ROFS)$/.test(String((e && e.code) || ''))) return fileTrouble(e);      // (the answer came, and could not be written)
  return text || `${who} did not answer.`;
}
// a file on this PC that could not be read or written ("EPERM: operation not permitted, open 'C:\\...'" was shown as it is; 26 Dec 2026)
function fileTrouble(e, what = 'the file') {
  const c = e && e.code;
  if (c === 'EPERM' || c === 'EACCES' || c === 'EROFS') return `Windows does not let the program write or read ${what}: it is read-only, or a folder guard (Controlled folder access) blocks it.`;
  if (c === 'EBUSY') return `Another program has ${what} open right now. Close it there, or try again in a moment.`;
  if (c === 'ENOSPC') return `The disk is full: ${what} could not be saved.`;
  if (c === 'ENOENT') return `The folder for ${what} is not there any more.`;
  return `${what[0].toUpperCase()}${what.slice(1)} could not be read or written (${c || (e && e.message) || 'unknown'}).`;
}
module.exports = { trouble, fileTrouble };
