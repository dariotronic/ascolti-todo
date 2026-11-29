// Test delle funzioni pure di www/lib.js: lettura dei link e classifica della ricerca.
// Si lanciano con `npm test` (Node 20 o più recente, nessuna dipendenza).
// Le pagine in fixtures/ sono estratti veri (solo i metadati) di Spotify, Apple Music, Deezer e Bandcamp:
// se un sito cambia il suo markup, rifai l'estratto e guarda quale test si rompe.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('../www/lib.js');

const page = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const album = (url, file) => lib.parseAlbumPage(url, page(file))?.album;

test('Spotify: pagina di un album', () => {
  const a = album('https://open.spotify.com/album/6GjwtEZcfenmOf6l18N7T7?nd=1', 'spotify-album.html');
  assert.equal(a.title, 'Kid A');
  assert.equal(a.artist, 'Radiohead');
  assert.equal(a.year, '2000');
  assert.equal(a.type, '');
  assert.match(a.cover, /^https:\/\/i\.scdn\.co\/image\//);
  assert.equal(a.sourceId, 'open.spotify.com/album/6GjwtEZcfenmOf6l18N7T7');
});

test('Spotify: pagina di un brano → il suo album', () => {
  const a = album('https://open.spotify.com/track/0xivCtzVVrdeq32s8EnOO6?nd=1', 'spotify-track.html');
  assert.equal(a.title, 'Kid A');
  assert.equal(a.artist, 'Radiohead');
  assert.equal(a.year, '2000');
});

test('Apple Music', () => {
  const a = album('https://music.apple.com/it/album/kid-a/1097862870', 'apple.html');
  assert.equal(a.title, 'Kid A');
  assert.equal(a.artist, 'Radiohead');
  assert.equal(a.year, '2000');
  assert.match(a.cover, /mzstatic\.com/);
});

test('Deezer', () => {
  const a = album('https://www.deezer.com/it/album/43197211', 'deezer.html');
  assert.equal(a.title, 'OK Computer OKNOTOK 1997 2017');
  assert.equal(a.artist, 'Radiohead');
  assert.equal(a.year, '1997');
});

test('Bandcamp (entità HTML nel titolo, anno da datePublished)', () => {
  const a = album('https://mortgarson.bandcamp.com/album/mother-earths-plantasia', 'bandcamp.html');
  assert.equal(a.title, 'Mother Earth\'s Plantasia');
  assert.equal(a.artist, 'Mort Garson');
  assert.equal(a.year, '2019');
});

test('Sito sconosciuto: solo il titolo della pagina, da cercare', () => {
  const html = '<html><head><title>Kid A - Radiohead | Un blog di musica</title></head></html>';
  assert.deepEqual(lib.parseAlbumPage('https://example.com/post/1', html), { query: 'Kid A - Radiohead' });
  const bot = '<html><head><title>Just a moment...</title></head></html>';
  assert.equal(lib.parseAlbumPage('https://example.com/x', bot), null);
});

test('Link: pulizia, identità e testo dall\'indirizzo', () => {
  assert.equal(lib.cleanSharedUrl('https://open.spotify.com/album/abc?si=XYZ'), 'https://open.spotify.com/album/abc?nd=1');
  assert.equal(lib.firstUrl('Ascolta questo! Https://open.spotify.com/album/abc?si=1 ciao'), 'https://open.spotify.com/album/abc?nd=1');
  assert.equal(lib.firstUrl('nessun link qui'), '');
  assert.equal(lib.canonicalLink('https://open.spotify.com/intl-it/album/abc?si=1'), 'open.spotify.com/album/abc');
  assert.equal(lib.canonicalLink('https://www.deezer.com/album/42/'), 'deezer.com/album/42');
  assert.equal(lib.queryFromUrl('https://x.bandcamp.com/album/mother-earths-plantasia'), 'mother earths plantasia');
  assert.equal(lib.queryFromUrl('https://www.deezer.com/album/43197211'), '');
});

test('decodeHtml', () => {
  assert.equal(lib.decodeHtml('Mother Earth&#39;s &amp; &quot;Plantasia&quot; &#x2014; caf&eacute;'), 'Mother Earth\'s & "Plantasia" — caf&eacute;');
});

test('sameAlbum ignora maiuscole, accenti e punteggiatura', () => {
  assert.ok(lib.sameAlbum({ title: 'Début', artist: 'Björk' }, { title: 'debut', artist: 'bjork' }));
  assert.ok(lib.sameAlbum({ title: 'OK Computer', artist: 'Radiohead' }, { title: 'OK Computer!', artist: 'Radiohead' }));
  assert.ok(!lib.sameAlbum({ title: 'OK Computer', artist: 'Radiohead' }, { title: 'OK Computer OKNOTOK', artist: 'Radiohead' }));
});

// Risultati finti, come arrivano dalle tre fonti (iTunes, Deezer, MusicBrainz)
const r = (source, title, artist, year = '', extra = {}) => ({ source, sourceId: title, title, artist, year, cover: source === 'musicbrainz' ? '' : `https://img/${source}/${title}`, type: '', ...extra });

test('Ricerca: l\'album cercato prima delle edizioni e dei singoli', () => {
  const lists = [
    [r('itunes', 'Kid A Mnesia', 'Radiohead', '2021'), r('itunes', 'Kid A', 'Radiohead', '2000'), r('itunes', 'Kid A', 'Radiohead', '2000', { type: 'single', sourceId: 'single' })],
    [r('deezer', 'Kid A (Live)', 'Radiohead'), r('deezer', 'Kid A', 'Radiohead')],
    [r('musicbrainz', 'Kid A', 'Radiohead', '2000')],
  ];
  const ranked = lib.rankResults(lists, 'kid a radiohead');
  assert.equal(ranked[0].title, 'Kid A');
  assert.equal(ranked[0].source, 'itunes');
  assert.equal(ranked[0].sources, 3);
  const titles = ranked.map((x) => x.title);
  assert.ok(titles.indexOf('Kid A (Live)') < titles.indexOf('Kid A Mnesia'), 'le edizioni prima degli album con parole in più');
  // Lo stesso album da tre fonti è un solo risultato
  assert.equal(titles.filter((t) => t === 'Kid A').length, 1);
});

test('Ricerca: l\'anno più vecchio e la copertina di riserva per MusicBrainz', () => {
  const lists = [
    [r('itunes', 'Abbey Road (Remastered 2009)', 'The Beatles', '2009')],
    [],
    [r('musicbrainz', 'Abbey Road', 'The Beatles', '1969'), r('musicbrainz', 'Abbey Road (Remastered 2009)', 'The Beatles', '1987')],
  ];
  const ranked = lib.rankResults(lists, 'abbey road');
  const original = ranked.find((x) => x.title === 'Abbey Road');
  assert.equal(original.year, '1969');
  assert.equal(original.coverAlt, 'https://img/itunes/Abbey Road (Remastered 2009)');
  const remaster = ranked.find((x) => x.title === 'Abbey Road (Remastered 2009)');
  assert.equal(remaster.year, '1987');
  assert.equal(ranked[0].title, 'Abbey Road');
});

test('Versioni', () => {
  assert.equal(lib.cmpVer('1.10.0', '1.9.3'), 1);
  assert.equal(lib.cmpVer('1.8.3', '1.8.3'), 0);
  assert.equal(lib.cmpVer('1.8', '1.8.1'), -1);
});

test('withTimeout', async () => {
  await assert.rejects(lib.withTimeout(new Promise(() => {}), 20), /TIMEOUT/);
  assert.equal(await lib.withTimeout(Promise.resolve(7), 1000), 7);
});

test('Generi: nomi di iTunes e Deezer raccolti in famiglie', () => {
  assert.equal(lib.normGenre('Alternativa'), 'Alternative');
  assert.equal(lib.normGenre('Alternative & Punk'), 'Alternative');
  assert.equal(lib.normGenre('Hip-Hop/Rap'), 'Hip-hop');
  assert.equal(lib.normGenre('Rap/Hip Hop'), 'Hip-hop');
  assert.equal(lib.normGenre('J-Pop'), 'Asiatica');
  assert.equal(lib.normGenre('Musica Asiatica'), 'Asiatica');
  assert.equal(lib.normGenre('Jungle/Drum’n’Bass'), 'Elettronica');
  assert.equal(lib.normGenre('MPB'), 'World');
  assert.equal(lib.normGenre('Pop/Rock'), 'Rock');
  assert.equal(lib.normGenre('Elettronica'), 'Elettronica');
  assert.equal(lib.normGenre('Electro'), 'Elettronica');
  assert.equal(lib.normGenre('R&B/Soul'), 'R&B e soul');
  assert.equal(lib.normGenre('Pop'), 'Pop');
  assert.equal(lib.normGenre('chanson'), 'Chanson');
  assert.equal(lib.normGenre(''), '');
});

test('Settimane di fila con almeno un ascolto', () => {
  const day = 864e5;
  const now = new Date(2026, 10, 27, 12).getTime(); // venerdì
  const at = (daysAgo) => now - daysAgo * day;
  // questa settimana, la scorsa e quella prima: 3 di fila; poi un buco; prima ancora 4 di fila
  const times = [at(1), at(8), at(15), at(36), at(43), at(50), at(57)];
  assert.deepEqual(lib.weekStreaks(times, now), { current: 3, best: 4 });
  // l'ultima è della settimana scorsa: la serie vale ancora (questa non è finita)
  assert.deepEqual(lib.weekStreaks([at(8), at(15)], now), { current: 2, best: 2 });
  // niente da due settimane: serie interrotta
  assert.deepEqual(lib.weekStreaks([at(20)], now), { current: 0, best: 1 });
  assert.deepEqual(lib.weekStreaks([], now), { current: 0, best: 0 });
});

test('Parole in tutti gli alfabeti', () => {
  assert.deepEqual(lib.tokens('Björk – Début!'), ['bjork', 'debut']);
  assert.deepEqual(lib.tokens('Røyksopp'), ['royksopp']);
  assert.deepEqual(lib.tokens('Mø'), ['mo']);
  assert.deepEqual(lib.tokens('Œuvre Straße Łódź'), ['oeuvre', 'strasse', 'lodz']);
  assert.deepEqual(lib.tokens('Кино – Группа крови'), ['kino', 'gruppa', 'krovi']);
  assert.deepEqual(lib.tokens('坂本龍一'), ['坂本龍一']);
  assert.deepEqual(lib.tokens('ソリッド・ステイト・サヴァイヴァー'), ['ソリッド', 'ステイト', 'サヴァイヴァー']);
  assert.deepEqual(lib.tokens('ＳＴＲＡＹ　ＳＨＥＥＰ'), ['stray', 'sheep']); // lettere larghe
  assert.deepEqual(lib.tokens('ｶﾞ'), ['ガ']); // katakana stretta, con il suo dakuten
  assert.deepEqual(lib.tokens('블랙핑크'), ['블랙핑크']);
});

test('Doppioni: album diversi in alfabeti non latini restano diversi', () => {
  assert.equal(lib.sameAlbum({ title: '音楽図鑑', artist: '坂本龍一' }, { title: '千のナイフ', artist: '坂本龍一' }), false);
  assert.equal(lib.sameAlbum({ title: 'Группа крови', artist: 'Кино' }, { title: 'Звезда по имени Солнце', artist: 'Кино' }), false);
  assert.equal(lib.sameAlbum({ title: '千のナイフ', artist: '坂本龍一' }, { title: '千のナイフ', artist: '坂本龍一' }), true);
  // stesso album con il nome latino come alternativa
  assert.equal(lib.sameAlbum({ title: 'STRAY SHEEP', artist: '米津玄師', altArtist: 'Kenshi Yonezu' },
    { title: 'Stray Sheep', artist: 'Kenshi Yonezu' }), true);
  // un titolo fatto solo di simboli non basta per dire che è lo stesso album
  assert.equal(lib.sameAlbum({ title: '!!!', artist: '' }, { title: '???', artist: '' }), false);
});

test('Album giapponesi: cosa vale come giapponese', () => {
  assert.equal(lib.isJapanese({ title: 'STRAY SHEEP', artist: '米津玄師' }), true);
  assert.equal(lib.isJapanese({ title: '空中キャンプ', artist: 'フィッシュマンズ' }), true);
  // artista straniero trascritto in katakana: no
  assert.equal(lib.isJapanese({ title: 'Kid A', artist: 'レディオヘッド' }), false);
  assert.equal(lib.isJapanese({ title: 'Abbey Road (Remastered)', artist: 'ビートルズ' }), false);
});

// Estratti veri della ricerca "kenshi yonezu" negli store italiano e giapponese (stessi id)
const itStore = [
  { source: 'itunes', sourceId: '1837658528', artistId: 754725624, title: 'IRIS OUT', artist: 'Kenshi Yonezu', type: 'single' },
  { source: 'itunes', sourceId: '1648272179', artistId: 754725624, title: 'KICK BACK', artist: 'Kenshi Yonezu', type: 'single' },
  { source: 'itunes', sourceId: '1097862870', artistId: 657515, title: 'Kid A', artist: 'Radiohead', type: '' },
];
const jpStore = [
  { source: 'itunes', sourceId: '1538265733', artistId: 754725624, title: 'STRAY SHEEP', artist: '米津玄師', type: '' },
  { source: 'itunes', sourceId: '1837658528', artistId: 754725624, title: 'IRIS OUT', artist: '米津玄師', type: 'single' },
  { source: 'itunes', sourceId: '1097862870', artistId: 657515, title: 'Kid A', artist: 'レディオヘッド', type: '' },
];

test('Album giapponesi: unione degli store italiano e giapponese', () => {
  const out = lib.addJapanese(itStore, jpStore);
  assert.deepEqual(out.map((r) => [r.title, r.artist, r.altArtist || '']), [
    ['IRIS OUT', '米津玄師', 'Kenshi Yonezu'], // c'è in tutti e due: al suo posto, con il nome originale
    ['KICK BACK', 'Kenshi Yonezu', ''],
    ['Kid A', 'Radiohead', ''], // la trascrizione in katakana non sostituisce il nome
    ['STRAY SHEEP', '米津玄師', 'Kenshi Yonezu'], // solo nello store giapponese: in fondo, artista latino dallo stesso artistId
  ]);
  assert.ok(out.every((r) => !('artistId' in r) && !('altTitle' in r)));
});

test('Album giapponesi: la ricerca in caratteri latini li mette in cima e li unisce a Deezer', () => {
  const deezer = [{ source: 'deezer', sourceId: '1', title: 'STRAY SHEEP', artist: 'Kenshi Yonezu', type: '' },
    { source: 'deezer', sourceId: '2', title: 'Kenshi Yonezu Piano Covers', artist: 'Piano Bar', type: '' }];
  const mb = [{ source: 'musicbrainz', sourceId: 'x', title: 'STRAY SHEEP', artist: '米津玄師', type: '' }];
  const ranked = lib.rankResults([lib.addJapanese(itStore, jpStore), deezer, mb], 'kenshi yonezu stray sheep');
  assert.equal(ranked[0].title, 'STRAY SHEEP');
  assert.equal(ranked[0].artist, '米津玄師');
  assert.equal(ranked[0].sources, 3); // iTunes, Deezer (nome latino) e MusicBrainz (nome originale): un solo risultato
  assert.equal(ranked.filter((r) => /stray sheep/i.test(r.title)).length, 1);
});

test('Cirillico e greco: in caratteri latini, come nei cataloghi', () => {
  assert.deepEqual(lib.tokens('Виктор Цой'), ['viktor', 'tsoi']);
  assert.deepEqual(lib.tokens('Аквариум'), ['akvarium']);
  assert.deepEqual(lib.tokens('Щедрик'), ['shchedrik']);
  assert.deepEqual(lib.tokens('Океан Ельзи'), ['okean', 'elzi']);
  assert.deepEqual(lib.tokens('Βαγγέλης'), ['vaggelis']); // lettera per lettera: γγ → gg
  assert.deepEqual(lib.tokens('Μίκης Θεοδωράκης'), ['mikis', 'theodorakis']);
  assert.equal(lib.sameAlbum({ title: 'Группа крови', artist: 'Кино' }, { title: 'Gruppa krovi', artist: 'Kino' }), true);
});

test('Refusi: distanza tra parole', () => {
  assert.equal(lib.editDistance('radiohed', 'radiohead'), 1);
  assert.equal(lib.editDistance('raidohead', 'radiohead'), 1); // lettere scambiate
  assert.equal(lib.editDistance('computr', 'computer'), 1);
  assert.equal(lib.editDistance('abc', 'xyz'), 3);
  assert.equal(lib.editDistance('radiohead', 'metallica', 2), 3); // si ferma oltre il massimo
});

test('Refusi: quando una parola vale come quella cercata', () => {
  assert.equal(lib.wordMatch('radiohead', 'radiohead'), 1);
  assert.equal(lib.wordMatch('radiohead', 'radio'), 1); // inizio di parola
  assert.equal(lib.wordMatch('radiohead', 'radiohed'), 0.75);
  assert.equal(lib.wordMatch('takeuchi', 'takeushi'), 0.75);
  assert.equal(lib.wordMatch('yamashita', 'yamasht'), 0.75); // refuso nell'inizio
  assert.equal(lib.wordMatch('ox', 'ok'), 0); // parole corte: solo giuste
  assert.equal(lib.wordMatch('kid', 'kids'), 0);
  assert.equal(lib.wordMatch('metallica', 'radiohead'), 0);
});

test("Refusi: la classifica mette in cima l'album giusto", () => {
  const lists = [[
    { source: 'itunes', sourceId: '1', title: 'MCP Performs Radiohead: OK Computer (Instrumental Version)', artist: 'MCP', type: '' },
    { source: 'itunes', sourceId: '2', title: 'OK Computer', artist: 'Radiohead', type: '' },
    { source: 'itunes', sourceId: '3', title: 'In Rainbows', artist: 'Radiohead', type: '' },
  ]];
  assert.equal(lib.rankResults(lists, 'radiohed ok computr')[0].sourceId, '2');
  assert.equal(lib.rankResults(lists, 'radiohead ok computer')[0].sourceId, '2');
  // scritto giusto vale più che con un refuso
  const exact = lib.rankResults([[{ source: 'deezer', sourceId: 'a', title: 'Ride On Time', artist: 'Tatsuro Yamashita', type: '' }]], 'tatsuro yamashita');
  const typo = lib.rankResults([[{ source: 'deezer', sourceId: 'a', title: 'Ride On Time', artist: 'Tatsuro Yamashita', type: '' }]], 'tatsuro yamashta');
  assert.ok(lib.relevance(exact[0], ['tatsuro', 'yamashita']) > lib.relevance(typo[0], ['tatsuro', 'yamashta']));
});

test('Ricerca di MusicBrainz: approssimata e senza caratteri speciali', () => {
  assert.equal(lib.mbQuery('radiohed ok computr'), 'radiohed~ ok computr~');
  assert.equal(lib.mbQuery('AC/DC Back in Black'), String.raw`ac\/dc back in black~`);
  assert.equal(lib.mbQuery('Tom AND Jerry: (live)'), String.raw`tom and jerry\: \(live\)`);
  assert.equal(lib.mbQuery('米津玄師 STRAY'), '米津玄師 stray~'); // il giapponese no: non separa le parole
  assert.equal(lib.mbQuery('Группа крови'), 'группа~ крови~');
});

// Estratti veri della ricerca degli artisti di MusicBrainz (solo i campi che servono)
const mbArtists = {
  mariya: [
    { id: '02bdc7ec-d102-4698-85e2-789a42d40b9c', name: '竹内まりや', 'sort-name': 'Takeuchi, Mariya',
      aliases: [{ name: '竹内まりや', 'sort-name': '竹内まりや' }, { name: 'Mariya Takeuchi', 'sort-name': 'Takeuchi, Mariya' }] },
    { id: '7e27faf7-a529-4dcb-bb0e-ffb134079f82', name: 'Plastic Love', 'sort-name': 'Plastic Love' },
  ],
  kino: [
    { id: '064db6e8-fdfb-4acb-a327-fc2de75b37de', name: 'Кино', 'sort-name': 'Kino', aliases: [{ name: 'Kino', 'sort-name': 'Kino' }] },
    { id: 'd25448fc-9981-410c-9ae7-0841e50822b3', name: 'Krovi', 'sort-name': 'Krovi' },
  ],
  radiohead: [{ id: 'a74b1b7f-71a5-4011-9441-d0b5e4122711', name: 'Radiohead', 'sort-name': 'Radiohead' }],
  beatles: [{ id: 'b10bbbfc-cf9e-42e0-be17-e2c3e1d2600d', name: 'The Beatles', 'sort-name': 'Beatles, The' }],
  kidA: [{ id: 'x', name: 'Kid A', 'sort-name': 'Kid A' }],
};

test('MusicBrainz: artista trovato con un nome alternativo, anche con un refuso', () => {
  assert.deepEqual(lib.pickArtist(mbArtists.mariya, 'mariya takeushi plastic love'),
    { id: '02bdc7ec-d102-4698-85e2-789a42d40b9c', alt: 'Mariya Takeuchi', rest: 'plastic love' });
  // solo il nome dell'artista: i suoi album
  assert.deepEqual(lib.pickArtist(mbArtists.mariya, 'mariya takeuchi'),
    { id: '02bdc7ec-d102-4698-85e2-789a42d40b9c', alt: 'Mariya Takeuchi', rest: '' });
  // "Кино" e "kino" sono la stessa parola: è il nome vero, e resta il titolo da cercare
  assert.deepEqual(lib.pickArtist(mbArtists.kino, 'kino gruppa krovi'),
    { id: '064db6e8-fdfb-4acb-a327-fc2de75b37de', alt: '', rest: 'gruppa krovi' });
});

test('MusicBrainz: quando non serve cercare per artista', () => {
  assert.equal(lib.pickArtist(mbArtists.kidA, 'kid a'), null); // è anche un titolo: ricerca normale
  assert.equal(lib.pickArtist(mbArtists.radiohead, 'radiohead'), null);
  assert.equal(lib.pickArtist(mbArtists.radiohead, 'ok computer'), null);
  assert.equal(lib.pickArtist([], 'qualsiasi cosa'), null);
  assert.deepEqual(lib.pickArtist(mbArtists.radiohead, 'radiohead ok computer'),
    { id: 'a74b1b7f-71a5-4011-9441-d0b5e4122711', alt: '', rest: 'ok computer' });
  assert.deepEqual(lib.pickArtist(mbArtists.beatles, 'beatles abbey road'),
    { id: 'b10bbbfc-cf9e-42e0-be17-e2c3e1d2600d', alt: '', rest: 'abbey road' }); // "the" non serve
});
