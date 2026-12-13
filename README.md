# Valor

A personal, local-only music player for Windows 11. Valor is built with Electron, React, TypeScript and Vite. It runs from a single portable `.exe` with no installer and no internet connection.

## Quick start

| What | Command |
| --- | --- |
| Install dependencies | `npm install` |
| Desktop app in development (Vite and Electron, hot reload) | `npm run dev:desktop` |
| Original browser version (unchanged, uses IndexedDB) | `npm run dev`, then open http://localhost:5173 |
| Build everything (type-check, renderer, main process) | `npm run build` |
| Run the built desktop app offline from this folder | `npm start` |
| Main-process self-checks | `npm test` |
| Lint | `npm run lint` |
| **Portable Windows build** | `npm run dist:portable` |

`npm run dist:portable` produces `release\Valor-1.0.0-portable.exe`. Copy that one file anywhere, such as a USB stick or `D:\Apps`, and double-click it. Nothing is installed. On each launch the portable `.exe` unpacks itself to a temporary folder and runs from there. Your library is **not** kept in that temporary folder (see the next section).

The `.exe` is **unsigned**, because no code-signing certificate is available. The first time you run it, Windows SmartScreen may show "Windows protected your PC". Choose *More info → Run anyway* only if you built the file yourself or trust where it came from. To remove the warning for good, sign the `.exe` with a certificate. Electron Builder's `win.signtoolOptions` and `CSC_LINK` cover this.

## Where Valor keeps your data

| Data | Location |
| --- | --- |
| Database (tracks, settings, wallpaper choice, listening history) | `%APPDATA%\Valor\data\valor.db` (SQLite) |
| Database backups made before schema upgrades | `%APPDATA%\Valor\data\valor.db.bak-v<N>` |
| Cover-art cache (safe to delete; rebuilt from the music files at next start) | `%APPDATA%\Valor\data\covers\` |
| Chromium/Electron internals | `%APPDATA%\Valor\` (other subfolders) |
| **Managed media folder** (default) | `%USERPROFILE%\Music\Valor\` |
| ├ imported music | `…\Valor\Music\` (folder imports keep their sub-folders; migrated tracks go in `Music\From Browser\`) |
| └ wallpapers | `…\Valor\Wallpapers\` |

You can change the media folder in **Settings → Media Folder & Data**. The change applies to new imports. Files Valor has already copied stay where they are and keep playing. Settings shows every path above, using the real values for your PC.

Full audio, video and wallpaper files are never stored in the database or in IndexedDB. The database holds only paths and metadata.

## How importing works

* **Import Music** imports one or more files. **Import Folder** imports a folder and everything under it.
* Supported formats: MP3, M4A/AAC, FLAC, WAV, OGG/OGA/Opus and WebM audio. Each file's first bytes are checked, so a corrupt or renamed file is reported as failed instead of being added.
* Each file is **copied** into the managed folder. The original is only ever read; it is never modified, moved or deleted. A name clash never overwrites a file: the copy becomes `name (1).mp3`, and so on.
* **Duplicates** are detected by a SHA-256 hash of the file contents. The same song under a different name or in another folder is skipped.
* Progress is shown while importing, with a Cancel button. At the end a summary lists how many files were imported, skipped as duplicates, unsupported, or failed, with the reason for each failure.
* Title, artist, album, duration and embedded cover art are read from the tags (ID3v1/v2, FLAC/Vorbis comments, MP4). When tags are missing, Valor uses the file name, `Unknown Artist`, `Unknown Album` and a default cover. If the tags have no duration, Valor measures it in the background.
* **Removing a track** asks which of two separate actions you want:
  * *Remove from library* only deletes the database entry. Valor's copy stays in the media folder.
  * *Remove and delete Valor's copy* also moves Valor's copy to the Recycle Bin.

  Neither action ever touches your original file.

## Wallpaper

**Settings → Choose Wallpaper** accepts an image (JPG, PNG, WebP, GIF, AVIF, BMP) or a video (MP4, M4V, WebM, OGV, MOV). The file is copied into `Wallpapers\`. Videos play muted and loop.

* **Still-background mode** pauses video and follows Windows' reduced-motion setting.
* **Restore Default** brings back the koi pond. Your copied wallpaper stays in the folder.
* If the wallpaper copy goes missing or cannot be decoded, Valor shows the default pond and explains why.

## Listening dashboard (Home)

Valor counts only the seconds of audio that actually played. It reads the audio element's position while it plays and ignores pauses, seek jumps and demo tracks. Pressing play without audio adds nothing.

* Each play is stored as a timestamped segment. Segments are saved on pause, track change, track end, playback error and window close.
* *Today*, *This week* and *This month* use your PC's local calendar. A week runs Monday through Sunday.
* Home shows the last 7 days and your top tracks by listening time.
* No analytics or telemetry are ever sent anywhere.

## Moving your browser library to the desktop app

The browser version stored imported songs as blobs in IndexedDB, which has no original file paths. Migration copies them out:

1. In the **browser version** (`npm run dev` in Chrome or Edge, at the same address you used before), open **Settings → Export Browser Library…** and pick a folder. Valor writes a `valor-export-<date>` folder there. It contains `audio\`, `covers\`, `wallpaper\` and `valor-export.json`. The manifest is written last, so an interrupted export is never mistaken for a complete one. IndexedDB is only read.
2. In the **desktop app**, open **Settings → Import Browser Export…**, choose that folder, and confirm or change the destination media folder. Progress is shown and the migration can be cancelled. Tracks Valor already has are skipped.
3. The result says *complete* only if every track was imported or was already present. A cancelled or partly failed run is reported as **not complete**. Running it again is safe and finishes the rest.

Your browser data is never deleted. It stays in the browser until you clear it yourself, after you have checked the desktop library.

If export isn't possible (Firefox and Safari cannot write folders), use a current Chrome or Edge. Or import your original music files directly with **Import Music** or **Import Folder**, which gives the same result.

## Security design

* The renderer runs with `contextIsolation: true`, `nodeIntegration: false` and `sandbox: true`. It loads only the bundled `dist/index.html`, under a strict Content-Security-Policy. New windows and navigation away from the app are blocked.
* The preload script exposes a small, typed `window.valorAPI` (see `electron/lib/valor-api-types.ts`). It gives no access to `ipcRenderer`, `fs` or Node.js.
* The renderer never sends a file path to the main process. Every file and folder is chosen in a native dialog opened by the main process. IPC requests are checked for sender origin, argument type and value range, and preferences are validated field by field.
* Media is served through the custom `valor://` protocol, which carries a track ID rather than a path. The main process looks the ID up in the database and serves the file with HTTP range support, so seeking works.
* Only one copy of Valor can run at a time, so two processes never write the database at once. Each database write goes to a temporary file that is then renamed into place.

## Project layout

```
electron/main.ts            window, dialogs, IPC handlers
electron/preload.ts         typed bridge (window.valorAPI)
electron/lib/db.ts          SQLite (sql.js) schema, migrations, queries, stats
electron/lib/media.ts       validation, hashing, copying, metadata ingest
electron/lib/migration.ts   browser-export migration, wallpaper install
electron/lib/protocol.ts    valor:// media protocol
electron/lib/metadataParser.ts  Node port of src/audio/metadataParser.ts
electron/test/core.test.js  self-checks (npm test)
scripts/dev-desktop.mjs     dev runner (Vite and Electron)
src/                        React UI (shared by browser and desktop builds)
src/storage/storageService.ts  the only place the UI touches storage
```

## Known limitations

* The `.exe` is unsigned (see above) and uses the default Electron icon.
* The portable `.exe` unpacks about 390 MB to `%TEMP%` on each start, so the first launch takes a few seconds.
* sql.js keeps the database in memory and rewrites the whole file on each change. This is fine for personal libraries of tens of thousands of tracks.
* Changing the media folder does not move files that were already imported.
* Some formats, such as `.mov` video and certain AAC variants, depend on what Chromium can decode. Files that cannot be played show a clear error.
