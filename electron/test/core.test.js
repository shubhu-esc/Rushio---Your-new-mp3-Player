// Self-checks for the main-process storage and media helpers (run: npm test).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const db = require('../dist/lib/db.js');
const media = require('../dist/lib/media.js');

test('week starts Monday, local dates', () => {
  assert.strictEqual(db.dateKey(db.startOfWeek(new Date(2026, 11, 13))), '2026-12-07'); // Sunday -> Monday
  assert.strictEqual(db.dateKey(db.startOfWeek(new Date(2026, 11, 7))), '2026-12-07'); // Monday
});

test('stats count only played seconds by local day/week/month', () => {
  const now = new Date(2026, 11, 13, 12);
  const seg = (d, sec, id = 'a') => ({ track_id: id, track_title: id, track_artist: '', track_album: '', started_at: d.toISOString(), duration_sec: sec });
  const s = db.computeStats([
    seg(new Date(2026, 11, 13, 9), 100),
    seg(new Date(2026, 11, 8, 9), 50, 'b'),
    seg(new Date(2026, 11, 1, 9), 25, 'b'),
    seg(new Date(2026, 10, 30, 9), 10),
    seg(new Date(2026, 11, 13, 9), 0),
  ], now);
  assert.deepStrictEqual([s.todaySec, s.weekSec, s.monthSec, s.totalSec], [100, 150, 175, 185]);
  assert.strictEqual(s.topTracks[0].trackId, 'a');
  assert.strictEqual(s.days.length, 7);
  assert.strictEqual(s.days[6].seconds, 100);
});

test('audio sniffing and safe names', () => {
  assert.ok(media.looksLikeAudio(Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00', 'latin1'), 'mp3'));
  assert.ok(media.looksLikeAudio(Buffer.from([0xff, 0xfb, 0x90, 0x64, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 'mp3'));
  assert.ok(!media.looksLikeAudio(Buffer.from('<html>hello world!', 'latin1'), 'mp3'));
  assert.strictEqual(media.safeName('a:b?.mp3'), 'a_b_.mp3');
  assert.strictEqual(media.safeName('CON'), '_CON');
  assert.ok(media.isInside('C:\\M\\Valor', 'C:\\M\\Valor\\Music\\x.mp3'));
  assert.ok(!media.isInside('C:\\M\\Valor', 'C:\\M\\Valor2\\x.mp3'));
});

test('database: migrate, import copy, hash duplicate, prefs, reopen', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'valor-test-'));
  const dataDir = path.join(tmp, 'data');
  await db.initDb(dataDir);
  const src = path.join(tmp, 'song.mp3');
  fs.writeFileSync(src, Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(4000, 1)]));
  const before = fs.readFileSync(src);
  const r1 = await media.ingestAudio(src, path.join(tmp, 'lib'), path.join(dataDir, 'covers'));
  assert.strictEqual(r1.status, 'imported');
  const r2 = await media.ingestAudio(src, path.join(tmp, 'lib'), path.join(dataDir, 'covers'));
  assert.strictEqual(r2.status, 'duplicate');
  fs.writeFileSync(path.join(tmp, 'bad.mp3'), 'not audio at all, really not');
  assert.strictEqual((await media.ingestAudio(path.join(tmp, 'bad.mp3'), path.join(tmp, 'lib'), dataDir)).status, 'failed');
  assert.deepStrictEqual(fs.readFileSync(src), before, 'original untouched');
  const tracks = db.getTracks();
  assert.strictEqual(tracks.length, 1);
  assert.strictEqual(tracks[0].title, 'song');
  assert.strictEqual(tracks[0].artist, 'Unknown Artist');
  assert.ok(tracks[0].isManaged && tracks[0].filePath.startsWith(path.join(tmp, 'lib')));
  assert.strictEqual(db.setPreferences({ volume: 5, themeId: 'evil', density: 'compact' }).volume, 1);
  assert.strictEqual(db.getPreferences().themeId, 'deep-moss');
  await db.initDb(dataDir); // reopen: data persisted, migrations idempotent
  assert.strictEqual(db.getTracks().length, 1);
  assert.strictEqual(db.getPreferences().density, 'compact');
});

test('migration: copies export, restores prefs/wallpaper, rerun is idempotent, cancel is not complete', async () => {
  const migration = require('../dist/lib/migration.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'valor-mig-'));
  await db.initDb(path.join(tmp, 'data'));
  const exp = path.join(tmp, 'export');
  fs.mkdirSync(path.join(exp, 'audio'), { recursive: true });
  fs.mkdirSync(path.join(exp, 'covers'));
  fs.mkdirSync(path.join(exp, 'wallpaper'));
  fs.writeFileSync(path.join(exp, 'audio', '1.mp3'), Buffer.concat([Buffer.from('ID3'), Buffer.alloc(3000, 7)]));
  fs.writeFileSync(path.join(exp, 'covers', '1.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
  fs.writeFileSync(path.join(exp, 'wallpaper', 'wallpaper.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(path.join(tmp, 'secret.mp3'), Buffer.concat([Buffer.from('ID3'), Buffer.alloc(100, 1)]));
  const manifest = {
    format: 'valor-browser-export', version: 2,
    tracks: [
      { fileName: 'Song.mp3', title: 'Browser Song', artist: 'A', album: 'B', durationSec: 12, audioFile: 'audio/1.mp3', coverFile: 'covers/1.jpg', coverMimeType: 'image/jpeg' },
      { fileName: 'escape.mp3', audioFile: '../secret.mp3' },
    ],
    wallpaper: { file: 'wallpaper/wallpaper.png', fileName: 'pond.png' },
    preferences: { themeId: 'crimson-slate', stillOverride: true },
  };
  fs.writeFileSync(path.join(exp, 'valor-export.json'), JSON.stringify(manifest));
  const opts = {
    exportDir: exp, manifest: await migration.readExportManifest(exp),
    musicDir: path.join(tmp, 'lib', 'Music'), wallpaperDir: path.join(tmp, 'lib', 'Wallpapers'),
    coverCacheDir: path.join(tmp, 'data', 'covers'), isCancelled: () => false, onProgress: () => {},
  };
  const r1 = await migration.runMigration(opts);
  assert.strictEqual(r1.imported, 1);
  assert.strictEqual(r1.failed, 1, 'path outside the export is refused');
  assert.strictEqual(r1.complete, false);
  assert.ok(r1.wallpaper && r1.preferences);
  const t = db.getTracks()[0];
  assert.deepStrictEqual([t.title, t.artist, t.album, t.hasCover], ['Browser Song', 'A', 'B', true]);
  assert.ok(t.filePath.includes(path.join('Music', 'From Browser')));
  assert.strictEqual(db.getPreferences().themeId, 'crimson-slate');
  assert.ok(db.getWallpaperRow().filePath.startsWith(path.join(tmp, 'lib', 'Wallpapers')));

  opts.manifest.tracks.pop();
  const r2 = await migration.runMigration(opts);
  assert.deepStrictEqual([r2.imported, r2.duplicates, r2.complete], [0, 1, true]);
  const r3 = await migration.runMigration({ ...opts, isCancelled: () => true });
  assert.deepStrictEqual([r3.cancelled, r3.complete], [true, false]);
  assert.ok(fs.existsSync(path.join(exp, 'audio', '1.mp3')), 'export left intact');
});

test('v4: album-level art, overrides, favorites, playlists, player state', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'valor-v4-'));
  await db.initDb(path.join(tmp, 'data'));
  const covers = path.join(tmp, 'data', 'covers');
  fs.mkdirSync(covers, { recursive: true });
  const add = (n, album, cover) => {
    const coverPath = cover ? path.join(covers, `${n}.jpg`) : null;
    if (coverPath) fs.writeFileSync(coverPath, 'img');
    const file = path.join(tmp, `${n}.mp3`);
    fs.writeFileSync(file, 'x');
    return db.insertTrack({ filePath: file, fileName: `${n}.mp3`, contentHash: n, title: n, artist: 'Band', album,
      durationSec: 1, mimeType: 'audio/mpeg', fileSize: 1, lastModified: 0, coverPath, coverMimeType: cover ? 'image/jpeg' : null });
  };
  const a = add('a', 'LP', false);
  const b = add('b', 'lp', true); // same album, different case
  const c = add('c', 'Single', false);
  let byId = Object.fromEntries(db.getTracks().map((t) => [t.id, t]));
  assert.strictEqual(byId[a].albumKey, byId[b].albumKey);
  assert.strictEqual(byId[a].artUrl, `valor://cover/${b}`, 'track without art shows the album cover');
  assert.strictEqual(byId[a].artSource, 'embedded');
  assert.strictEqual(byId[c].artUrl, null);

  db.setAlbumArt(byId[a].albumKey, path.join(tmp, 'override.png'));
  byId = Object.fromEntries(db.getTracks().map((t) => [t.id, t]));
  assert.ok(byId[a].artUrl.startsWith('valor://album-art/') && byId[b].artSource === 'override');
  db.clearAlbumArt(byId[a].albumKey);
  assert.strictEqual(db.getTracks().find((t) => t.id === b).artSource, 'embedded');

  db.setFavorite(c, true);
  assert.deepStrictEqual(db.getTracks().filter((t) => t.isFavorite).map((t) => t.id), [c]);

  const pl = db.createPlaylist('Road');
  db.setPlaylistTracks(pl, [c, a, 'nope', c]);
  assert.deepStrictEqual(db.getPlaylists()[0].trackIds, [c, a, c]);
  db.deleteTrack(a);
  assert.deepStrictEqual(db.getPlaylists()[0].trackIds, [c, c], 'deleting a track drops it from playlists');
  db.deletePlaylist(pl);
  assert.strictEqual(db.getPlaylists().length, 0);
  assert.strictEqual(db.getTracks().length, 2, 'deleting a playlist keeps tracks');

  db.setPlayerState(db.sanitizePlayerState({ items: [b, c, 5], index: 9, shuffle: true, repeat: 'bogus', positionSec: 42, original: null }));
  assert.deepStrictEqual(db.getPlayerState(), { items: [b, c], index: 1, original: null, shuffle: true, repeat: 'off', positionSec: 42 });

  db.recordSegment({ trackId: b, trackTitle: 'b', trackArtist: '', trackAlbum: '', startedAt: new Date().toISOString(), endedAt: new Date().toISOString(), durationSec: 5 });
  assert.ok(db.getTracks().find((t) => t.id === b).lastPlayedAt > 0);
  db.flushDb();
});

test('YouTube links: only single videos, rebuilt from the ID', () => {
  const { canonicalYouTubeUrl: c } = require('../dist/lib/youtube.js');
  const want = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  for (const ok of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?si=abc',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&index=2',
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    '  https://youtube.com/watch?v=dQw4w9WgXcQ  ',
  ]) assert.strictEqual(c(ok), want, ok);
  for (const bad of [
    'https://evil.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com.evil.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=--exec=calc',
    'https://www.youtube.com/playlist?list=PL123',
    'file:///C:/Windows/win.ini',
    'not a url',
    'https://www.youtube.com/watch?v=short',
  ]) assert.strictEqual(c(bad), null, bad);
});

test('YouTube playlists: link check and video list parsing', () => {
  const { canonicalYouTubePlaylistUrl: c, parsePlaylistJson } = require('../dist/lib/youtube.js');
  const want = 'https://www.youtube.com/playlist?list=PLabc_123-x';
  for (const ok of ['https://www.youtube.com/playlist?list=PLabc_123-x', 'https://music.youtube.com/playlist?list=PLabc_123-x&si=z'])
    assert.strictEqual(c(ok), want, ok);
  for (const bad of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1', 'https://evil.com/playlist?list=PL1', 'https://www.youtube.com/playlist?list=--exec', 'https://www.youtube.com/playlist'])
    assert.strictEqual(c(bad), null, bad);
  // A Mix is unviewable as /playlist, so it becomes its seed video's watch URL.
  assert.strictEqual(c('https://youtube.com/playlist?list=RD9JDSGhhiOwI&playnext=1&si=x'), 'https://www.youtube.com/watch?v=9JDSGhhiOwI&list=RD9JDSGhhiOwI');
  assert.strictEqual(c('https://www.youtube.com/playlist?list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs'), 'https://www.youtube.com/playlist?list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs');
  const list = parsePlaylistJson(JSON.stringify({ title: ' Road trip ', entries: [
    { id: 'dQw4w9WgXcQ', title: 'Song A' },
    { id: 'aaaaaaaaaaa', title: '[Private video]' },
    { id: '--exec=calc', title: 'Bad' },
    null,
  ] }));
  assert.deepStrictEqual(list, { name: 'Road trip', videos: [{ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Song A' }] });
});

test('Spotify: links, embed parsing, YouTube search terms', () => {
  const sp = require('../dist/lib/spotify.js');
  const id = '37i9dQZF1DXcBWIGoYBM5M';
  for (const ok of [
    `https://open.spotify.com/playlist/${id}?si=abc`,
    `https://open.spotify.com/intl-de/playlist/${id}`,
    `https://open.spotify.com/embed/playlist/${id}`,
    `spotify:playlist:${id}`,
  ]) assert.deepStrictEqual(sp.parseSpotifyLink(ok), { kind: 'playlist', id }, ok);
  assert.deepStrictEqual(sp.parseSpotifyLink('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT'), { kind: 'track', id: '4cOdK2wGLETKBW3PvgPWqT' });
  for (const bad of [
    `https://evil.com/playlist/${id}`,
    `http://open.spotify.com/playlist/${id}`,
    `https://open.spotify.com/artist/${id}`,
    'https://open.spotify.com/playlist/short',
    `https://open.spotify.com.evil.com/playlist/${id}`,
    'nonsense',
  ]) assert.strictEqual(sp.parseSpotifyLink(bad), null, bad);

  const page = (entity) =>
    `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity } } } } })}</script></html>`;
  const pl = sp.parseEmbedHtml(page({ name: 'Mix', trackList: [
    { title: 'A', subtitle: 'X, Y', duration: 200000, entityType: 'track' },
    { title: 'Ep', subtitle: 'Pod', duration: 1, entityType: 'episode' },
  ] }), 'playlist');
  assert.deepStrictEqual(pl, { kind: 'playlist', name: 'Mix', tracks: [{ title: 'A', artists: 'X, Y', durationSec: 200, album: undefined }] });
  const al = sp.parseEmbedHtml(page({ name: 'LP', trackList: [{ title: 'B', subtitle: 'Z', duration: 60000 }] }), 'album');
  assert.strictEqual(al.tracks[0].album, 'LP');
  const tr = sp.parseEmbedHtml(page({ name: 'Song', duration: 213000, artists: [{ name: 'Rick' }] }), 'track');
  assert.deepStrictEqual(tr.tracks, [{ title: 'Song', artists: 'Rick', durationSec: 213 }]);
  assert.throws(() => sp.parseEmbedHtml('<html></html>', 'track'));

  assert.deepStrictEqual(sp.youtubeSearchFor({ title: 'A', artists: 'X, Y', durationSec: 200 }), {
    query: 'ytsearch5:X - A audio',
    matchFilter: 'duration >= 180 & duration <= 220',
  });
});

test('Spotify sign-in: PKCE, loopback callback, API paging', async () => {
  const auth = require('../dist/lib/spotifyAuth.js');
  const sp = require('../dist/lib/spotify.js');
  const pair = auth.pkcePair();
  assert.match(pair.verifier, /^[A-Za-z0-9_-]{43,128}$/);
  assert.strictEqual(pair.challenge, require('node:crypto').createHash('sha256').update(pair.verifier).digest('base64url'));
  assert.ok(auth.isClientId('0123456789abcdef0123456789ABCDEF'));
  assert.ok(!auth.isClientId('0123456789abcdef'));
  const u = new URL(auth.authorizeUrl('0123456789abcdef0123456789abcdef', 'ch', 'st'));
  assert.strictEqual(u.origin, 'https://accounts.spotify.com');
  assert.strictEqual(u.searchParams.get('redirect_uri'), auth.REDIRECT_URI);
  assert.ok(!u.searchParams.has('client_secret'));

  const port = 43799;
  const wait = auth.waitForCallback('good', 5000, port);
  const forged = await fetch(`http://127.0.0.1:${port}/callback?code=evil&state=bad`);
  assert.match(await forged.text(), /not accepted/);
  await fetch(`http://127.0.0.1:${port}/callback?code=thecode&state=good`);
  assert.strictEqual(await wait, 'thecode');
  const denied = assert.rejects(auth.waitForCallback('s', 5000, port), /cancelled/);
  await fetch(`http://127.0.0.1:${port}/callback?error=access_denied&state=s`);
  await denied;

  const pages = {
    'https://api.spotify.com/v1/playlists/P': { name: 'Big' },
    'https://api.spotify.com/v1/playlists/P/items?limit=100&offset=0': {
      total: 3, next: 'https://api.spotify.com/v1/playlists/P/items?limit=100&offset=100',
      items: [{ item: { type: 'track', name: 'A', duration_ms: 1000, artists: [{ name: 'X' }], album: { name: 'L' } } }, { item: { type: 'episode', name: 'Pod' } }],
    },
    'https://api.spotify.com/v1/playlists/P/items?limit=100&offset=100': { total: 3, next: null, items: [{ track: { name: 'B', artists: [] } }, { item: null }] },
  };
  const list = await sp.fetchPlaylistViaApi('P', async () => 't', async (url) => pages[url]);
  assert.deepStrictEqual(list, {
    kind: 'playlist', name: 'Big', total: 3,
    tracks: [{ title: 'A', artists: 'X', durationSec: 1, album: 'L' }, { title: 'B', artists: '', durationSec: 0, album: undefined }],
  });
});

test('v5: import groups for the Folders list, equalizer preference', async () => {
  const root = path.join(os.tmpdir(), 'Valor', 'Music');
  const g = (...p) => db.groupFromPath(path.join(root, ...p), root);
  assert.strictEqual(g('song.mp3'), 'Individual imports');
  assert.strictEqual(g('Road Trip', 'CD1', 'a.mp3'), 'Road Trip');
  assert.strictEqual(g('YouTube', 'v.mp3'), 'YouTube');
  assert.strictEqual(g('Spotify', 'Mix', 's.mp3'), 'Spotify · Mix');
  assert.strictEqual(g('Spotify', 's.mp3'), 'Spotify');
  assert.strictEqual(db.groupFromPath(path.join(os.tmpdir(), 'elsewhere', 'x.mp3'), root), 'Other imports');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'valor-v5-'));
  await db.initDb(path.join(tmp, 'data'));
  const base = { fileName: 'a.mp3', title: 'a', artist: 'b', album: 'c', durationSec: 1, mimeType: 'audio/mpeg', fileSize: 1, lastModified: 0, coverPath: null, coverMimeType: null };
  db.insertTrack({ ...base, filePath: path.join(tmp, 'a.mp3'), contentHash: 'a', importGroup: 'Road Trip' });
  db.insertTrack({ ...base, filePath: path.join(tmp, 'b.mp3'), contentHash: 'b' });
  assert.deepStrictEqual(db.getTracks().map((t) => t.importGroup), ['Road Trip', 'Other imports']);
  assert.strictEqual(db.backfillImportGroups(root), 0); // nothing missing, nothing rewritten

  assert.deepStrictEqual(db.getPreferences().equalizer, { enabled: true, preset: 'flat', gains: [0, 0, 0, 0, 0, 0] });
  db.setPreferences({ equalizer: { enabled: false, preset: 'rock', gains: [40, -40, 2.4, 'x', 0] } });
  assert.deepStrictEqual(db.getPreferences().equalizer, { enabled: false, preset: 'rock', gains: [12, -12, 2, 0, 0, 0] });
});

test('v6: metadata edits and revert, remove + undo, window placement, extra tags', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'valor-v6-'));
  await db.initDb(path.join(tmp, 'data'));
  const base = { fileName: 'a.mp3', durationSec: 1, mimeType: 'audio/mpeg', fileSize: 1, lastModified: 0, coverPath: null, coverMimeType: null };
  const id = db.insertTrack({ ...base, filePath: path.join(tmp, 'a.mp3'), contentHash: 'h1', title: 'Teh Song', artist: 'Band', album: 'LP', importGroup: 'X' });
  const t = () => db.getTracks().find((r) => r.id === id);

  db.saveTrackEdits(id, db.sanitizeEdits({ title: 'The Song', year: '1999', genre: 'Rock', trackNo: '3' }));
  assert.deepStrictEqual([t().title, t().artist, t().year, t().genre, t().trackNo], ['The Song', 'Band', '1999', 'Rock', 3]);
  assert.strictEqual(db.getImportedText(id).title, 'Teh Song'); // imported value kept for revert
  db.saveTrackEdits(id, db.sanitizeEdits({ title: null }));
  assert.strictEqual(t().title, 'Teh Song');
  assert.strictEqual(t().year, '1999'); // other fields untouched
  assert.throws(() => db.sanitizeEdits({ year: '99' }), /four digits/);
  assert.throws(() => db.sanitizeEdits({ trackNo: '0' }), /1 to 999/);

  const pl = { id: db.createPlaylist('Mix') };
  db.setPlaylistTracks(pl.id, [id]);
  db.setFavorite(id, true);
  const snap = db.snapshotTrack(id);
  db.deleteTrack(id);
  assert.strictEqual(t(), undefined);
  assert.strictEqual(db.restoreTrack(snap), true);
  assert.deepStrictEqual([t().isFavorite, t().year, db.getPlaylists().find((p) => p.id === pl.id).trackIds], [true, '1999', [id]]);
  assert.strictEqual(db.restoreTrack(snap), false); // already back: no duplicate

  const { placeWindow } = require('../dist/lib/windowPlacement.js');
  const primary = { x: 0, y: 0, width: 1920, height: 1040 };
  assert.deepStrictEqual(placeWindow({ x: 100, y: 80, width: 1000, height: 700 }, [primary], primary), { x: 100, y: 80, width: 1000, height: 700 });
  // saved on a monitor that is gone -> centred on the primary screen
  assert.deepStrictEqual(placeWindow({ x: 2500, y: 100, width: 1000, height: 700 }, [primary], primary), { x: 460, y: 170, width: 1000, height: 700 });
  // too small or bigger than the screen -> clamped
  assert.deepStrictEqual(placeWindow({ x: 0, y: 0, width: 200, height: 9000 }, [primary], primary), { x: 0, y: 0, width: 720, height: 1040 });
  // partly below the screen -> pulled up so it fits
  assert.deepStrictEqual(placeWindow({ x: 300, y: 600, width: 1000, height: 700 }, [primary], primary), { x: 300, y: 340, width: 1000, height: 700 });
  assert.deepStrictEqual(placeWindow(null, [primary], primary), { x: 320, y: 110, width: 1280, height: 820 });

  const { parseAudioFile } = require('../dist/lib/metadataParser.js');
  const frame = (fid, txt) => { const body = Buffer.concat([Buffer.from([0]), Buffer.from(txt, 'latin1')]); const h = Buffer.alloc(10); h.write(fid, 0, 'ascii'); h.writeUInt32BE(body.length, 4); return Buffer.concat([h, body]); };
  const frames = Buffer.concat([frame('TIT2', 'T'), frame('TDRC', '2004-05-01'), frame('TCON', '(17)Rock'), frame('TRCK', '3/12')]);
  const head = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, frames.length]);
  const f = path.join(tmp, 'tags.mp3');
  fs.writeFileSync(f, Buffer.concat([head, frames, Buffer.alloc(300)]));
  const m = await parseAudioFile(f, 'tags.mp3', fs.statSync(f).size);
  assert.deepStrictEqual([m.year, m.genre, m.trackNo], ['2004', 'Rock', 3]);
});

test('m3u8: parse, match and build; per-track gain validation; v7 prefs', async () => {
  const { parseM3u, matchEntries, buildM3u } = require('../dist/lib/m3u.js');
  const base = path.join(os.tmpdir(), 'lists');
  const lib = [
    { id: 'a', filePath: path.join(os.tmpdir(), 'Music', 'Song A.mp3'), fileName: 'Song A.mp3', title: 'Song A', artist: 'Band', durationSec: 200 },
    { id: 'b', filePath: path.join(os.tmpdir(), 'Music', 'b.flac'), fileName: 'b.flac', title: 'Bee', artist: 'Other', durationSec: 61.4 },
    { id: 'c', filePath: path.join(os.tmpdir(), 'Music', 'c.mp3'), fileName: 'c.mp3', title: 'Twin', artist: 'X', durationSec: 10 },
    { id: 'd', filePath: path.join(os.tmpdir(), 'Music', 'd.mp3'), fileName: 'd.mp3', title: 'Twin', artist: 'Y', durationSec: 10 },
  ];
  // Round trip keeps order and duplicates.
  const text = buildM3u('Mix', [lib[1], lib[0], lib[1]]);
  assert.match(text, /^#EXTM3U\r\n#PLAYLIST:Mix\r\n#EXTINF:61,Other - Bee\r\n/);
  assert.deepStrictEqual(matchEntries(parseM3u(text), base, lib), { ids: ['b', 'a', 'b'], unmatched: [] });
  // Foreign list: relative path by file name, file:// URL, EXTINF name, ambiguous title, web URL, plain missing file.
  const foreign = '﻿#EXTM3U\n#EXTINF:200,Whatever\n..\\elsewhere\\Song A.mp3\n' +
    `file:///${lib[1].filePath.replace(/\\/g, '/')}\n#EXTINF:5,Band - Song A\nmissing.mp3\n#EXTINF:10,Twin\ngone.mp3\nhttp://radio.example/stream\n\nnope.ogg\n`;
  const r = matchEntries(parseM3u(foreign), base, lib);
  assert.deepStrictEqual(r.ids, ['a', 'b', 'a']);
  assert.deepStrictEqual(r.unmatched, ['Twin (gone.mp3)', 'http://radio.example/stream', 'nope.ogg']);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'valor-v7-'));
  await db.initDb(path.join(tmp, 'data'));
  assert.deepStrictEqual(db.getPreferences().playback, { leveling: false, crossfadeSec: 0 });
  assert.deepStrictEqual(db.sanitizePreferences({ playback: { leveling: true, crossfadeSec: 5 } }).playback, { leveling: true, crossfadeSec: 0 });
  assert.deepStrictEqual(
    db.sanitizePreferences({ trackLanguages: { 'a1-b2': 'hindi', 'x': 'french', '../evil': 'nepali', ok_3: 'english' } }).trackLanguages,
    { 'a1-b2': 'hindi', ok_3: 'english' },
    'only known languages on plain ids survive',
  );
  const id = db.insertTrack({ fileName: 'g.mp3', durationSec: 1, mimeType: 'audio/mpeg', fileSize: 1, lastModified: 0, coverPath: null, coverMimeType: null, filePath: path.join(tmp, 'g.mp3'), contentHash: 'g1', title: 'G', artist: 'A', album: 'L', importGroup: 'X' });
  db.saveTrackEdits(id, db.sanitizeEdits({ gainDb: -4.3 }));
  assert.strictEqual(db.getTracks()[0].gainDb, -4.5); // stored in 0.5 dB steps
  db.saveTrackEdits(id, db.sanitizeEdits({ title: 'New' }));
  assert.strictEqual(db.getTracks()[0].gainDb, -4.5); // editing details keeps the gain
  db.saveTrackEdits(id, db.sanitizeEdits({ gainDb: null, title: null }));
  assert.strictEqual(db.getTracks()[0].gainDb, null);
  assert.throws(() => db.sanitizeEdits({ gainDb: 9 }), /between -12 and \+6/);
});

test('tags: M4A with moov after the audio, Ogg Vorbis comments; m3u ambiguous file names', async () => {
  const { parseAudioFile } = require('../dist/lib/metadataParser.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'valor-tags-'));
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const atom = (type, ...payload) => { const body = Buffer.concat(payload); return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]); };
  // ffmpeg's default layout: ftyp, a large mdat, then moov (tags + duration) past the first 4 MB.
  const mvhd = Buffer.alloc(100); mvhd.writeUInt32BE(1000, 12); mvhd.writeUInt32BE(330000, 16);
  const ilst = atom('ilst', atom('\xa9nam', atom('data', Buffer.alloc(8), Buffer.from('Late Tags'))), atom('\xa9ART', atom('data', Buffer.alloc(8), Buffer.from('Moov Band'))));
  const m4a = Buffer.concat([atom('ftyp', Buffer.from('M4A \0\0\0\0')), atom('mdat', Buffer.alloc(5 * 1024 * 1024)), atom('moov', atom('mvhd', mvhd), atom('udta', atom('meta', Buffer.alloc(4), ilst)))]);
  fs.writeFileSync(path.join(tmp, 'late.m4a'), m4a);
  const m = await parseAudioFile(path.join(tmp, 'late.m4a'), 'late.m4a', m4a.length);
  assert.deepStrictEqual([m.title, m.artist, m.durationSec], ['Late Tags', 'Moov Band', 330]);

  // One Ogg page holding a Vorbis comment packet.
  const le = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  const entries = ['TITLE=Ogg Song', 'ARTIST=Ogg Band', 'REPLAYGAIN_TRACK_GAIN=-3.10 dB'].map((e) => Buffer.concat([le(Buffer.byteLength(e)), Buffer.from(e)]));
  const packet = Buffer.concat([Buffer.from('\x03vorbis', 'latin1'), le(4), Buffer.from('test'), le(entries.length), ...entries, Buffer.from([1])]);
  const page = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(22), Buffer.from([1, packet.length]), packet]);
  fs.writeFileSync(path.join(tmp, 's.ogg'), page);
  const o = await parseAudioFile(path.join(tmp, 's.ogg'), 's.ogg', page.length);
  assert.deepStrictEqual([o.title, o.artist, o.replayGainDb], ['Ogg Song', 'Ogg Band', -3.1]);

  // Two songs share a file name: a playlist entry naming it elsewhere must not pick one of them.
  const { parseM3u, matchEntries } = require('../dist/lib/m3u.js');
  const lib = [
    { id: 'x', filePath: path.join(tmp, 'A', 'Track01.mp3'), fileName: 'Track01.mp3', title: 'One', artist: 'A', durationSec: 1 },
    { id: 'y', filePath: path.join(tmp, 'B', 'Track01.mp3'), fileName: 'Track01.mp3', title: 'Uno', artist: 'B', durationSec: 1 },
  ];
  const r = matchEntries(parseM3u(`D:\\CD\\Track01.mp3\n${lib[1].filePath}\n#EXTINF:1,A - One\nD:\\CD\\Track01.mp3\n`), tmp, lib);
  assert.deepStrictEqual(r, { ids: ['y', 'x'], unmatched: ['D:\\CD\\Track01.mp3'] });
});

test('lyrics: USLT in MP3, .lrc side file, search terms for the lyrics site', async () => {
  const { parseAudioFile } = require('../dist/lib/metadataParser.js');
  const { localLyrics, lyricsQuery } = require('../dist/lib/lyrics.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'valor-lyrics-'));
  // ID3v2.3 with one USLT frame: UTF-8 encoding byte 3, language "eng", empty description.
  const body = Buffer.concat([Buffer.from([3]), Buffer.from('eng'), Buffer.from([0]), Buffer.from('[00:01.00]Hello\nWorld')]);
  const frame = Buffer.concat([Buffer.from('USLT'), Buffer.from([0, 0, 0, body.length, 0, 0]), body]);
  const id3 = Buffer.concat([Buffer.from('ID3'), Buffer.from([3, 0, 0, 0, 0, 0, frame.length]), frame, Buffer.alloc(64)]);
  fs.writeFileSync(path.join(tmp, 'a.mp3'), id3);
  const m = await parseAudioFile(path.join(tmp, 'a.mp3'), 'a.mp3', id3.length);
  assert.strictEqual(m.lyrics, '[00:01.00]Hello\nWorld');
  assert.deepStrictEqual(await localLyrics(path.join(tmp, 'a.mp3')), { text: '[00:01.00]Hello\nWorld', source: 'file' });

  fs.writeFileSync(path.join(tmp, 'b.mp3'), Buffer.alloc(256));
  assert.strictEqual(await localLyrics(path.join(tmp, 'b.mp3')), null);
  fs.writeFileSync(path.join(tmp, 'b.lrc'), '﻿[00:02.00]Side file\n');
  assert.deepStrictEqual(await localLyrics(path.join(tmp, 'b.mp3')), { text: '[00:02.00]Side file', source: 'lrc' });

  assert.deepStrictEqual(lyricsQuery('Suki Waterhouse - Good Looking [OFFICIAL LYRIC VIDEO]', 'Suki Waterhouse'), { title: 'Good Looking', artist: 'Suki Waterhouse' });
  assert.deepStrictEqual(lyricsQuery('Hey Mama (feat. Nicki Minaj)', 'David Guetta, AFROJACK'), { title: 'Hey Mama', artist: 'David Guetta' });
  assert.deepStrictEqual(lyricsQuery('Smack That', 'Akon/ Eminem'), { title: 'Smack That', artist: 'Akon' });
  assert.deepStrictEqual(lyricsQuery('Adele - Skyfall', 'Unknown Artist'), { title: 'Skyfall', artist: 'Adele' });
});

test('radio relay: private addresses are refused after resolving', async () => {
  const { resolvesPublic } = require('../dist/lib/protocol.js');
  for (const bad of ['127.0.0.1', '10.1.2.3', '100.64.0.1', '172.31.255.1', '192.168.0.1', '169.254.169.254', '0.0.0.0', '[::1]', '[fe80::1]', '[fd00::1]', '[::ffff:192.168.0.1]', 'localhost', 'no-such-host.invalid']) {
    assert.equal(await resolvesPublic(bad), false, bad);
  }
  for (const ok of ['8.8.8.8', '1.1.1.1', '[2606:4700:4700::1111]']) assert.equal(await resolvesPublic(ok), true, ok);
});

test('radio relay: public http(s) audio only', () => {
  const { isRelayableStreamUrl, isAudioContentType } = require('../dist/lib/protocol.js');
  assert.ok(isRelayableStreamUrl('http://kathy.torontocast.com:3330/stream/1/'));
  assert.ok(isRelayableStreamUrl('https://ice4.somafm.com/groovesalad-128-mp3'));
  for (const bad of ['file:///C:/x.mp3', 'http://localhost:8080/', 'http://127.0.0.1/', 'http://192.168.1.10/', 'http://10.0.0.2/', 'http://172.20.0.1/', 'http://[::1]/', 'http://printer.local/', 'nonsense']) {
    assert.ok(!isRelayableStreamUrl(bad), bad);
  }
  assert.ok(isAudioContentType('audio/mpeg'));
  assert.ok(isAudioContentType('audio/aacp'));
  assert.ok(isAudioContentType('application/ogg'));
  assert.ok(!isAudioContentType('text/html; charset=utf-8'));
  assert.ok(!isAudioContentType('application/json'));
  assert.ok(!isAudioContentType(null));
});
