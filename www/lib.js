'use strict';
/* Funzioni pure, senza DOM né plugin: le usa app.js (caricato dopo questo file)
   e le provano i test in test/ con `npm test`. In fondo, l'export per Node. */

/* ---------- Testo ---------- */
// Parole minuscole senza accenti né punteggiatura, in qualsiasi alfabeto: "Björk – Début!" → ["bjork", "debut"],
// "Røyksopp" → ["royksopp"], "坂本龍一" → ["坂本龍一"]. Le lettere dell'Europa del nord e dell'est che non si
// scompongono in lettera + accento si riportano a mano. NFKD rende normali anche le lettere larghe ("ＳＴＲＡＹ")
// e la katakana stretta; NFC poi ricompone kana e hangul, così "ガ" resta "ガ".
// Cirillico e greco diventano caratteri latini, come li scrivono di solito i cataloghi: "Кино – Группа крови" →
// ["kino", "gruppa", "krovi"], così "Kino" e "Кино" sono la stessa parola (ricerca, doppioni, filtro).
const FOLD = {
  'ø': 'o', 'æ': 'ae', 'œ': 'oe', 'ß': 'ss', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ı': 'i',
  // cirillico (russo, ucraino, bielorusso, serbo, macedone); й, ё, ї perdono il segno con gli altri accenti
  'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ж': 'zh', 'з': 'z', 'и': 'i', 'к': 'k', 'л': 'l',
  'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'kh', 'ц': 'ts',
  'ч': 'ch', 'ш': 'sh', 'щ': 'shch', 'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya', 'і': 'i', 'є': 'ye',
  'ґ': 'g', 'ў': 'u', 'ђ': 'dj', 'ј': 'j', 'љ': 'lj', 'њ': 'nj', 'ћ': 'c', 'џ': 'dz', 'ѓ': 'g', 'ќ': 'k', 'ѕ': 'dz',
  // greco
  'α': 'a', 'β': 'v', 'γ': 'g', 'δ': 'd', 'ε': 'e', 'ζ': 'z', 'η': 'i', 'θ': 'th', 'ι': 'i', 'κ': 'k', 'λ': 'l',
  'μ': 'm', 'ν': 'n', 'ξ': 'x', 'ο': 'o', 'π': 'p', 'ρ': 'r', 'σ': 's', 'ς': 's', 'τ': 't', 'υ': 'y', 'φ': 'f',
  'χ': 'ch', 'ψ': 'ps', 'ω': 'o',
};
function tokens(s) {
  return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase()
    .replace(/[øæœßłđðþı\u0370-\u03ff\u0400-\u04ff]/g, (c) => FOLD[c] ?? c)
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/* ---------- Refusi ---------- */
// Quante modifiche (lettera tolta, aggiunta, cambiata o due lettere scambiate) separano due parole:
// "radiohed" → "radiohead" = 1, "raidohead" → "radiohead" = 1. Si ferma appena supera max.
function editDistance(a, b, max = Infinity) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}

// Quanto una parola trovata corrisponde a una cercata: 1 uguale (o ne è l'inizio, da 3 lettere), 0.75 con un refuso
// (da 5 lettere; due refusi da 8), 0 niente. Le parole corte devono essere giuste: "ok" non diventa "ox".
function wordMatch(t, qt) {
  if (t === qt || (qt.length >= 3 && t.startsWith(qt))) return 1;
  const max = qt.length >= 8 ? 2 : qt.length >= 5 ? 1 : 0;
  if (max && t.length >= 4 && editDistance(t, qt, max) <= max) return 0.75;
  // refuso nell'inizio di una parola più lunga: "yamash" → "yamashita"
  if (max && t.length > qt.length && editDistance(t.slice(0, qt.length), qt, max) <= max) return 0.75;
  return 0;
}

// Testo per la ricerca di MusicBrainz (sintassi Lucene): caratteri speciali protetti, parole in minuscolo
// (AND, OR e NOT sarebbero operatori) e ricerca approssimata ("~") sulle parole di almeno 5 lettere,
// così trova anche con un refuso. Non per il giapponese, che non separa le parole con gli spazi.
function mbQuery(q) {
  return String(q || '').trim().split(/\s+/).filter(Boolean).map((w) => {
    const word = w.toLowerCase().replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, '\\$&');
    return /^[\p{L}\p{N}]{5,}$/u.test(w) && !JA_ANY.test(w) ? `${word}~` : word;
  }).join(' ');
}
const words = (s) => tokens(s).join(' ');

// Un album può avere anche il nome in caratteri latini (altTitle, altArtist): "米津玄師" è anche "Kenshi Yonezu"
const nameVariants = (x) => [[x.title, x.artist], ...(x.altTitle || x.altArtist ? [[x.altTitle || x.title, x.altArtist || x.artist]] : [])];

// Lo stesso album, scritto in qualsiasi modo: stesse parole nel titolo e nell'artista (in uno dei due nomi)
const sameAlbum = (a, b) => nameVariants(a).some(([t1, a1]) => nameVariants(b).some(([t2, a2]) => {
  const t = words(t1);
  return t !== '' && t === words(t2) && words(a1) === words(a2);
}));

/* ---------- Artisti con un altro nome (MusicBrainz) ---------- */
// La ricerca degli album di MusicBrainz non guarda i nomi alternativi degli artisti; quella degli artisti sì
// (alias e nome per l'ordinamento). Tra gli artisti trovati con la ricerca si prende il primo il cui nome,
// in una delle sue forme, è tutto dentro le parole cercate: "mariya takeushi plastic love" → 竹内まりや
// (alias "Mariya Takeuchi", con il refuso), e restano da cercare nel titolo "plastic love".
// Se l'artista corrisponde con il suo nome vero, serve solo se resta qualcosa da cercare nel titolo:
// "kid a" da solo è un titolo dei Radiohead, non l'artista che si chiama Kid A.
// Restituisce { id, alt, rest } (alt = il nome latino trovato, se diverso da quello vero), oppure null.
const fromSortName = (s) => String(s || '').replace(/^(.+?),\s*(.+)$/, '$2 $1'); // "Takeuchi, Mariya" → "Mariya Takeuchi"
function pickArtist(artists, q) {
  const Q = tokens(q);
  for (const a of (artists || []).slice(0, 5)) {
    const aliases = a.aliases || [];
    const names = [a.name, fromSortName(a['sort-name']), ...aliases.map((x) => x.name), ...aliases.map((x) => fromSortName(x['sort-name']))]
      .filter(Boolean);
    for (const [i, name] of names.entries()) {
      const T = tokens(name).filter((t) => !STOPWORDS.has(t));
      if (!T.length) continue;
      const used = new Set();
      const all = T.every((t) => {
        const k = Q.findIndex((qt, j) => !used.has(j) && (qt === t || (qt.length >= 3 && wordMatch(t, qt) > 0)));
        if (k < 0) return false;
        used.add(k);
        return true;
      });
      if (!all) continue;
      const rest = Q.filter((t, j) => !used.has(j) && !STOPWORDS.has(t)).join(' '); // "kid a": la "a" non è un titolo
      const viaAlias = i > 0 && words(name) !== words(a.name);
      if (!viaAlias && !rest) return null;
      return { id: a.id, alt: viaAlias && !JA_ANY.test(name) ? name : '', rest };
    }
  }
  return null;
}

/* ---------- Album giapponesi ---------- */
// Lo store giapponese di iTunes trova gli artisti giapponesi anche scritti in caratteri latini ("kenshi yonezu"),
// e li restituisce con il nome originale ("米津玄師"). Però trascrive in katakana anche gli artisti stranieri
// ("レディオヘッド / Kid A"): vale come album giapponese solo se il titolo contiene caratteri giapponesi
// o l'artista contiene kanji o hiragana.
const JA_ANY = /[\u3040-\u30ff\u31f0-\u31ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9f]/;
const JA_KANJI_HIRA = /[\u3040-\u309f\u3400-\u4dbf\u4e00-\u9fff]/;
const isJapanese = (r) => JA_ANY.test(r.title || '') || JA_KANJI_HIRA.test(r.artist || '');

// Unisce ai risultati dello store italiano quelli giapponesi. L'id di un album è lo stesso in tutti gli store:
// se l'album c'è in tutti e due, resta al suo posto con il nome originale e quello latino come alternativa;
// altrimenti va in fondo, con il nome latino dell'artista se lo store italiano lo conosce (stesso artistId).
function addJapanese(itList, jpList) {
  const romanArtist = new Map(itList.filter((r) => r.artistId).map((r) => [r.artistId, r.artist]));
  const out = itList.map((r) => ({ ...r }));
  for (const j of jpList) {
    if (!isJapanese(j)) continue;
    const i = out.findIndex((r) => r.sourceId === j.sourceId);
    if (i >= 0) out[i] = { ...j, altTitle: out[i].title, altArtist: out[i].artist };
    else out.push({ ...j, altArtist: romanArtist.get(j.artistId) || '' });
  }
  return out.map(({ artistId, ...r }) => {
    if (!r.altTitle || words(r.altTitle) === words(r.title)) delete r.altTitle;
    if (!r.altArtist || words(r.altArtist) === words(r.artist)) delete r.altArtist;
    return r;
  });
}

/* ---------- Unione e ordinamento dei risultati di ricerca ---------- */
// Parole che indicano un'edizione dello stesso album: pesano meno delle parole "estranee"
const QUALIFIERS = new Set(['live', 'remaster', 'remastered', 'deluxe', 'edition', 'version', 'anniversary', 'expanded',
  'bonus', 'mono', 'stereo', 'reissue', 'edizione', 'remix', 'remixes', 'ep', 'single', 'track', 'tracks']);
const STOPWORDS = new Set(['the', 'a', 'an', 'of', 'and', 'il', 'lo', 'la', 'i', 'gli', 'le', 'di', 'e']);

// Titolo "di base", senza indicazioni di edizione: "Abbey Road (Remastered 2009)" → "abbey road"
const baseTitle = (title) => tokens(title).filter((t) => !QUALIFIERS.has(t) && !/^\d+$/.test(t)).join(' ');

// Lo stesso album da più fonti diventa un solo risultato: copertina dalla fonte più affidabile
// (le liste arrivano in ordine iTunes, Deezer, MusicBrainz) e l'anno più vecchio, cioè quello dell'uscita originale.
// Per ogni album conta anche quante fonti lo conoscono (edizioni comprese): è un buon indizio di quello "giusto".
function mergeResults(lists) {
  const entries = [];
  const byKey = new Map();  // titolo + artista → risultato
  const groups = new Map(); // titolo di base + artista → { fonti, copertina di riserva }
  lists.forEach((list, engineIdx) => list.forEach((r, pos) => {
    // Ogni nome dell'album vale come chiave: "米津玄師 / STRAY SHEEP" (iTunes, anche "Kenshi Yonezu"),
    // "Kenshi Yonezu / STRAY SHEEP" (Deezer) e "米津玄師 / STRAY SHEEP" (MusicBrainz) sono un solo risultato
    const variants = nameVariants(r);
    const groupKeys = variants.map(([t, a]) => baseTitle(t) + '|' + words(a));
    const group = groupKeys.map((k) => groups.get(k)).find(Boolean) || { sources: new Set(), cover: '' };
    group.sources.add(engineIdx);
    if (!group.cover && r.cover && r.source !== 'musicbrainz') group.cover = r.cover;
    groupKeys.forEach((k) => groups.set(k, group));

    const keys = variants.map(([t, a]) => words(t) + '|' + words(a));
    let prev = keys.map((k) => byKey.get(k)).find(Boolean);
    if (!prev) {
      prev = { ...r, engineIdx, pos, group };
      entries.push(prev);
    } else {
      if (!prev.cover && r.cover) prev.cover = r.cover;
      if (r.year && (!prev.year || r.year < prev.year)) prev.year = r.year;
      prev.pos = Math.min(prev.pos, pos);
    }
    keys.forEach((k) => byKey.set(k, prev));
  }));
  return entries.map((r) => {
    const { group, ...rest } = r;
    // Le copertine di MusicBrainz a volte mancano: di riserva quella di un'altra edizione dello stesso album
    const coverAlt = r.source === 'musicbrainz' && group.cover && group.cover !== r.cover ? group.cover : '';
    return { ...rest, sources: group.sources.size, ...(coverAlt ? { coverAlt } : {}) };
  });
}

// Quanto un risultato corrisponde a ciò che è stato cercato
function relevance(r, Q) {
  const T = tokens(r.title), A = tokens(r.artist);
  const best = (qt, list) => list.reduce((m, t) => Math.max(m, wordMatch(t, qt)), 0);
  const inQuery = (t) => Q.some((qt) => wordMatch(t, qt) > 0);
  // Una parola con un refuso conta un po' meno di una scritta giusta
  const covered = Q.reduce((sum, qt) => sum + Math.max(best(qt, T), best(qt, A)), 0) / Q.length;
  const extra = T.filter((t) => !inQuery(t) && !STOPWORDS.has(t));
  const extraQualifiers = extra.filter((t) => QUALIFIERS.has(t) || /^\d+$/.test(t)).length;
  const extraWords = extra.length - extraQualifiers;

  let score = 4 * covered;                                    // quante parole cercate ci sono
  if (T.some(inQuery) && extraWords === 0) score += 2;       // il titolo è proprio quello cercato
  if (A.some(inQuery)) {                                      // l'artista è tra le parole cercate…
    score += 0.5;
    score -= 0.2 * A.filter((t) => !inQuery(t) && !STOPWORDS.has(t)).length; // …ma con altre parole nel nome
  }
  score += 0.4 * Math.min((r.sources || 1) - 1, 2);           // conosciuto da più fonti
  score -= 0.6 * Math.min(extraWords, 5);                     // parole nel titolo che non hai scritto
  score -= 0.3 * Math.min(extraQualifiers, 3);                // "Live", "Remastered", "2016"…
  if (r.type) score -= 0.5;                                   // singoli ed EP dopo gli album
  return score - r.pos * 0.01;                                // a parità, l'ordine delle fonti
}

// Il punteggio migliore tra il nome originale e quello latino
const relevanceAny = (r, Q) => Math.max(...nameVariants(r).map(([title, artist]) => relevance({ ...r, title, artist }, Q)));

function rankResults(lists, q) {
  const Q = [...new Set(tokens(q))];
  return mergeResults(lists)
    .map((r) => ({ r, s: Q.length ? relevanceAny(r, Q) : -r.pos }))
    .sort((a, b) => b.s - a.s || a.r.engineIdx - b.r.engineIdx)
    .map((x) => x.r)
    .slice(0, 60);
}

/* ---------- Lettura dei link (Spotify, Apple Music, Deezer, Bandcamp) ---------- */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decodeHtml(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    try { return String.fromCodePoint(code); } catch { return m; }
  });
}

function metaFrom(html) {
  const get = (name) => {
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']`, 'i');
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`, 'i');
    const m = html.match(re1) || html.match(re2);
    return m ? decodeHtml(m[1]).trim() : '';
  };
  const title = decodeHtml((html.match(/<title[^>]*>([^<]*)/i) || [])[1] || '').trim();
  return { get, title };
}

const yearIn = (s) => (String(s || '').match(/\b(19|20)\d{2}\b/) || [])[0] || '';

// Identità stabile di un link: senza "?si=…", "intl-it" e simili, così lo stesso album copiato due volte è riconosciuto
function canonicalLink(raw) {
  try {
    const u = new URL(raw);
    const path = u.pathname.replace(/^\/intl-[a-z]{2}(-[a-z]{2})?\//i, '/').replace(/\/$/, '');
    return `${u.hostname.replace(/^www\./, '')}${path}`;
  } catch { return raw; }
}

// Da una pagina di Spotify, Apple Music, Deezer, Bandcamp (o un sito qualsiasi) ricava titolo, artista, anno e copertina.
// Restituisce { album }, oppure { query } (testo da cercare) per i siti che non conosce, oppure null.
function parseAlbumPage(url, html) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  const { get, title: pageTitle } = metaFrom(html);
  const ogTitle = get('og:title');
  const desc = get('og:description');
  const cover = get('og:image');
  const release = yearIn(get('music:release_date'));
  let title = '', artist = '', year = release, type = '';
  // "Album", "Singolo"/"Single", "EP" nella descrizione (Spotify, Apple Music, Deezer)
  const typeIn = (s) => (/\b(singolo|single)\b/i.test(s) ? 'single' : /\bEP\b/.test(s) ? 'ep' : '');

  if (host.endsWith('spotify.com')) {
    // Album: "Ascolta Kid A - Album di Radiohead | Spotify" + "Radiohead · Album · 2000 · 11 brani"
    // Brano: "In Limbo" + "Radiohead · Kid A · Brano · 2000" → si prende l'album
    const parts = desc.split(' · ');
    if (/\/track\//.test(url) && parts.length >= 3) {
      artist = parts[0]; title = parts[1];
    } else {
      artist = parts[0] || '';
      type = typeIn(parts[1] || '');
      title = ogTitle.replace(/^(Listen to|Ascolta|Escucha|Écouter|Hör dir)\s+/i, '')
        .replace(/\s+-\s+(Album|EP|Single|Singolo|Compilation).*$/i, '').replace(/\s*\|\s*Spotify$/i, '');
    }
    year = year || yearIn(desc);
  } else if (host.endsWith('music.apple.com')) {
    // "Kid A di Radiohead su Apple Music" (cambia con la lingua: by/on, von/auf…)
    const m = ogTitle.match(/^(.*)\s+(?:di|by|von|de|par)\s+(.*?)\s+(?:su|on|auf|en|sur)\s+Apple Music$/i);
    if (m) { title = m[1]; artist = m[2]; } else title = ogTitle;
    year = year || yearIn(desc);
    type = typeIn(desc);
  } else if (host.endsWith('deezer.com')) {
    // "Kid A" + "Radiohead - album - 2000 - 11 canzoni"
    title = ogTitle;
    artist = desc.split(' - ')[0] || '';
    year = year || yearIn(desc);
    type = typeIn(desc);
  } else if (host.endsWith('bandcamp.com')) {
    // "Mother Earth's Plantasia, by Mort Garson"
    const m = ogTitle.match(/^(.*),\s+by\s+(.*)$/);
    if (m) { title = m[1]; artist = m[2]; } else title = ogTitle;
    year = year || yearIn((html.match(/"datePublished"\s*:\s*"([^"]+)"/) || [])[1]
      || (html.match(/released\s+[A-Za-z]+\s+\d{1,2},\s+(\d{4})/) || [])[1]);
  } else {
    // Sito qualsiasi: il titolo della pagina (senza il nome del sito) serve solo come testo da cercare
    const query = (ogTitle || pageTitle).replace(/\s*[|–—-]\s*[^|–—-]+$/, '').trim();
    return query && !/challenge|just a moment|access denied/i.test(query) ? { query } : null;
  }
  title = title.trim(); artist = artist.trim();
  if (!title) return null;
  return { album: { source: 'link', sourceId: canonicalLink(url), title, artist, year, cover, type } };
}

// Se la pagina non si legge (per esempio un controllo anti-bot), qualcosa si ricava dall'indirizzo:
// ".../album/mother-earths-plantasia" → "mother earths plantasia"
function queryFromUrl(url) {
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean);
    const i = parts.findIndex((p) => /^(album|release|record)s?$/i.test(p));
    const slug = i >= 0 ? parts[i + 1] : '';
    return slug && !/^\d+$/.test(slug) ? decodeURIComponent(slug).replace(/[-_+]+/g, ' ').trim() : '';
  } catch { return ''; }
}

// I link condivisi da Spotify hanno "?si=…": da telefono rimandano all'app invece che alla pagina.
// "nd=1" (no deeplink) è il parametro che Spotify stesso usa per restare sulla pagina web.
function cleanSharedUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.hostname.endsWith('spotify.com')) return `${u.origin}${u.pathname}?nd=1`;
    return u.href;
  } catch { return raw; }
}

// Il primo link in un testo condiviso o copiato (/i: alcune tastiere mettono la maiuscola, "Https://…")
const firstUrl = (text) => {
  const found = (String(text || '').match(/https?:\/\/[^\s<>"']+/i) || [])[0];
  return found ? cleanSharedUrl(found) : '';
};

/* ---------- Statistiche ---------- */
// I generi arrivano con nomi diversi da iTunes (in italiano) e Deezer: si raccolgono in poche famiglie.
// L'ordine conta: "J-Pop" prima di "Pop", "Alternative & Punk" va in Alternative, "Pop/Rock" in Rock.
const GENRES = [
  [/alternativ|indie/, 'Alternative'], [/hip.?hop|\brap\b/, 'Hip-hop'], [/r&b|r'n'b|soul|funk/, 'R&B e soul'],
  [/j-?pop|j-?rock|k-?pop|c-?pop|anime|city pop|kayokyoku|giappon|japan|asiat|asian/, 'Asiatica'],
  [/elettron|electro|dance|techno|house|edm|jungle|drum|bass|breakbeat|garage|trance/, 'Elettronica'], [/jazz/, 'Jazz'], [/classic/, 'Classica'],
  [/colonn|soundtrack|film|giochi|games/, 'Colonne sonore'], [/metal/, 'Metal'], [/punk/, 'Punk'], [/rock/, 'Rock'],
  [/cantautor|singer/, 'Cantautori'], [/reggae|dub/, 'Reggae'], [/blues/, 'Blues'], [/country/, 'Country'], [/folk/, 'Folk'],
  [/world|mondo|latin|brasil|\bmpb\b|bossa|samba|africa/, 'World'], [/new age|ambient|easy listening|lounge/, 'Ambient e lounge'], [/pop/, 'Pop'],
];
function normGenre(g) {
  const s = String(g || '').trim();
  if (!s) return '';
  const hit = GENRES.find(([re]) => re.test(s.toLowerCase()));
  return hit ? hit[1] : s.charAt(0).toUpperCase() + s.slice(1);
}

// Settimane di fila (da lunedì a domenica) con almeno un ascolto: quella in corso (che vale anche se
// l'ultimo ascolto è della settimana scorsa: questa non è ancora finita) e la più lunga di sempre
function weekStreaks(times, now = Date.now()) {
  const weekOf = (t) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return Math.round(d.getTime() / (7 * 864e5));
  };
  const weeks = [...new Set(times.map(weekOf))].sort((a, b) => a - b);
  let best = 0, run = 0, prev = null;
  for (const w of weeks) {
    run = prev !== null && w === prev + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = w;
  }
  const has = new Set(weeks);
  let w = has.has(weekOf(now)) ? weekOf(now) : weekOf(now) - 1;
  let current = 0;
  while (has.has(w)) { current++; w--; }
  return { current, best };
}

/* ---------- Varie ---------- */
// Confronto di versioni "1.10.0" > "1.9.3"
const cmpVer = (a, b) => {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return Math.sign(d); }
  return 0;
};

// Una richiesta che non risponde non deve lasciare "Cerco…" per sempre
function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('TIMEOUT')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

if (typeof module === 'object' && module.exports) {
  module.exports = {
    tokens, sameAlbum, baseTitle, isJapanese, addJapanese, editDistance, wordMatch, mbQuery, pickArtist, mergeResults, relevance, rankResults, decodeHtml, metaFrom, yearIn,
    canonicalLink, parseAlbumPage, queryFromUrl, cleanSharedUrl, firstUrl, cmpVer, withTimeout, normGenre, weekStreaks,
  };
}
