// Item pictures, the game's own (tools/export_item_art.py): data/item_art.json gives each item's place on one of the
// art/items/items_<n>.webp sheets. Used by the build pop-ups (items.js) and the Items page (items_page.js).
let A = null, loading = null;
export const loadArt = () => loading || (loading = fetch('data/item_art.json').then((r) => (r.ok ? r.json() : null)).then((j) => (A = j)).catch(() => null));
const bare = (n) => String(n).replace(/\s*\([^)]*\)\s*$/, '').replace(/^(Runemastered|Runeforged|Superior)\s+/, '').trim();
function find(names) {
  const list = names.filter(Boolean);
  for (const n of list) if (A.at[n]) return A.at[n];
  for (const n of list) { const b = bare(n); if (A.at[b]) return A.at[b]; }
  for (const n of list) {
    const s = ` ${bare(n)} `;
    const b = (A.bases || []).find((x) => s.includes(` ${x} `));
    if (b) return A.at[b];
  }
  return null;
}
// the picture as an element's HTML (empty when the game has none); names are tried in order (a unique, then its base)
export function pic(...names) {
  if (!A) return '';
  {
    const a = find(names);
    if (a) {
      const [s, x, y, w, h] = a;
      return `<div class="itemPic" style="width:${w}px;height:${h}px;background:url(art/items/items_${s}.webp) -${x}px -${y}px no-repeat"></div>`;
    }
  }
  return '';
}
// a small copy of the picture, at most box px tall and wide (for lists)
export function thumb(box, ...names) {
  if (!A) return '';
  {
    const a = find(names);
    if (a) {
      const [s, x, y, w, h] = a, k = Math.min(1, box / Math.max(w, h));
      return `<span class="itemThumb" style="width:${box}px;height:${box}px"><span style="width:${Math.round(w * k)}px;height:${Math.round(h * k)}px;`
        + `background:url(art/items/items_${s}.webp) -${Math.round(x * k)}px -${Math.round(y * k)}px / ${Math.round(2048 * k)}px auto no-repeat"></span></span>`;
    }
  }
  return `<span class="itemThumb" style="width:${box}px;height:${box}px"></span>`;
}
