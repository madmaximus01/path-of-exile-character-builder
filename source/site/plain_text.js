// What a search box compares: small letters, straight apostrophes and no accents, on both sides. A phone or a text copied from
// a page types "Alpha’s Howl", and nobody types the "ö" of Mjölner (23 Dec 2026: both found nothing).
export const plain = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019\u02bc`´]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2012-\u2015\u2212]/g, '-');
