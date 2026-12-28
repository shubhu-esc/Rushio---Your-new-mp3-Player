# Rushio

Made by Shubham Yadav

**Rushio is a local-first music player for Windows.** Your music lives on your PC, not in someone's cloud: import files and folders, or pull songs in from YouTube and Spotify links, and Rushio keeps one tidy, de-duplicated library you own.

* **Play your way:** queue, shuffle and repeat, a spinning vinyl Now Playing view, synced lyrics, a 6-band equalizer, crossfade and volume leveling, and a sleep timer.
* **Add music from anywhere:** drag and drop, Import Folder, or paste a YouTube video, YouTube playlist, or Spotify song, album or playlist link. Each song is saved as an MP3 with its title, artist and cover art.
* **rushio.fm:** live radio from around the world, from Japanese jazz to Bollywood to the news, built right in.
* **Made for you:** personalized mixes, favorites, playlists (M3U8 import and export) and a listening dashboard of what you actually play.
* **Make it yours:** themes, a video wallpaper, or your own image or video.
* **Private by design:** no account and no tracking. It only goes online for the features you use (downloads, lyrics, radio).

![Rushio: your songs as artwork cards over a video wallpaper, with folders, the equalizer and the player](docs/img/songs.jpg)

Built with Electron, React, TypeScript and Vite. It runs from a single portable `.exe` with no installer.

> Rushio's internal name is **Valor**: the `.exe`, window title and data folders (`%APPDATA%\Valor`, `Music\Valor`) still use it, and the rest of this README does too.

## Download (just want to use it)

1. Open the **[latest release](../../releases/latest)** and download `Valor-<version>-portable.exe`.
2. Double-click it. There is nothing to install, and nothing else is needed: YouTube and Spotify downloads work out of the box because yt-dlp and FFmpeg are included.
3. Windows may say "Windows protected your PC", because the file is not code-signed. Click **More info → Run anyway**.

Requires 64-bit Windows 10 or 11. The file is large (about 600 MB) because it carries the browser engine, yt-dlp and FFmpeg.

## How to use it

All screenshots are from a real Rushio library, taken in the app itself at 1440 × 900. Lyrics are blurred because song lyrics are copyrighted.

| 10 audio formats | 4 ways to add music | 6-band equalizer | 1000s of live stations | 0 accounts needed |
|---|---|---|---|---|
| MP3, M4A, AAC, FLAC, WAV, OGG, OGA, Opus, WebM, WEBA | files, folders, YouTube, Spotify | 6 presets + custom | rushio.fm, worldwide | everything runs on your PC |

### 1. Add your music

The left strip has four ways in, plus drag and drop:

- **Import music** picks one or more audio files; **Import folder** takes a whole folder and keeps its sub-folders.
- **Drag and drop** audio files from File Explorer onto the window.
- **From YouTube** saves one video, or a whole YouTube playlist, as MP3.
- **From Spotify** takes a song, album or playlist link (Share → Copy link in Spotify). Spotify's own audio is protected, so Rushio reads the song list and downloads a matching recording from YouTube, named and grouped the Spotify way. Songs you already have are skipped.

Rushio always **copies** into its own media folder and never changes, moves or deletes your originals. Duplicates are recognised by their content, even under another name. A progress bar with **Cancel** shows while it works, then a summary lists what was added, skipped or failed and why.

![From YouTube: paste a video or playlist link and press Download](docs/img/from-youtube.jpg)
![From Spotify: paste a song, album or playlist link and press Download](docs/img/from-spotify.jpg)

### 2. Browse your library

The tabs switch between **Home**, **Songs**, **Albums**, **Artists** and **Playlists**. In **Songs**:

- **All songs**, **Favorites**, **Recently added** and **Recently played** filter the list;
- **Sort** by library order, title, artist, album, duration or date added;
- **List | Cards** switches between a compact table and artwork cards (Rushio remembers your choice);
- click a song to play it (the list you started from becomes the queue); the heart adds it to Favorites.

![Songs as artwork cards: 594 tracks with filters, sort and the List / Cards switch](docs/img/songs.jpg)
![Songs as a compact list with title, artist, album and time](docs/img/songs-list.jpg)

**Search** (top right, or **Ctrl + F** / **/**) matches title, artist, album and file name as you type. **Albums** and **Artists** show every album and artist with its cover; open one to see its songs.

![Searching "adele" finds Rolling in the Deep and Skyfall](docs/img/search.jpg)
![Albums: 551 albums shown as cards with their artwork](docs/img/albums.jpg)

### 3. Folders, languages and the equalizer

**Folders** lists where your music came from: each imported folder, *Individual imports*, *YouTube*, each Spotify or YouTube playlist, with song counts. Click one to show only those songs. Below them, **Languages** groups your songs into Nepali, English and Hindi music, guessed offline from titles and artists (you can correct any song from its ⋯ menu).

The **Equalizer** has six bands (60 Hz to 14 kHz, ±12 dB), presets (Flat, Bass boost, Vocal, Treble boost, Rock, Acoustic), an on/off switch and **Reset to flat**. Moving a slider switches to *Custom*. Both panels fold away with the arrow in their corner.

![Folders panel showing the Languages groups, next to the Equalizer on the Rock preset](docs/img/folders-equalizer.jpg)

### 4. Home: your listening and your mixes

**Listening** shows how long you really listened today, this week and this month (only time audio was actually playing counts), a 7-day chart and your top songs.

![Home: listening time today, this week and this month, a 7-day chart and top tracks](docs/img/home.jpg)

**Made for you** builds mixes from your own library: *Music for you* (most played and favorites), *Fresh mix* (songs you haven't played lately), *Recently added*, *On repeat*, *Favorites*, a daily mix for each language, *Quick hits* (under 3½ minutes) and *Shuffle everything*. Click a mix to play it.

![Made for you: ten mixes such as Music for you, Fresh mix, Nepali mix and Quick hits](docs/img/mixes.jpg)

### 5. Play music

The player in the bottom-right corner shows the song, its progress and time, and has **shuffle**, **previous**, **play/pause**, **next**, **repeat** (off → all → one), the **Now Playing** button and the volume. The arrow at its top folds it away and brings it back.

![The player: cover, title, progress bar, shuffle, previous, play, next, repeat, Now Playing and volume](docs/img/player.jpg)

**Now Playing** (the square button, or click the song) opens the big view with the cover and controls on the left and two tabs on the right:

- **Queue:** everything coming up. Jump to a song, move it up or down, remove it, or **Clear queue**.
- **Lyrics:** synced lyrics that follow the song, from a lyrics file next to the song or from LRCLIB online.
- **Sleep timer:** stop after 15, 30, 45 or 60 minutes, or at the end of this song.

Your queue, song, position, shuffle and repeat are saved and come back, paused, the next time you open Rushio.

![Now Playing with the queue: 594 songs, each with move up, move down and remove](docs/img/now-playing.jpg)
![Now Playing with synced lyrics (blurred here) from LRCLIB](docs/img/lyrics.jpg)

### 6. Do more with a song: the ⋯ menu

Every song has a **⋯** button:

- **Play next** / **Add to queue**;
- **Add to playlist**, or **New playlist…** with this song in it;
- **Language:** set Nepali, English or Hindi yourself;
- **Edit details…**: change title, artist, album, year, genre and track number. Changes are kept in Rushio only; your audio file is never rewritten, and **Revert** brings back the original;
- **Track details…**: format, codec, bitrate, sample rate, channels, file size, where the file is, and a per-song **volume adjustment**;
- **Change album artwork…** uses your own image for the whole album;
- **Locate file…** fixes a song whose file was moved;
- **Remove from library…** removes the entry (with **Undo** for 2 minutes), or also moves Rushio's copy to the Recycle Bin. Your original file is never touched.

![The ⋯ menu of a song: play next, add to queue, add to playlist, language, edit details, track details, artwork and locate file](docs/img/song-menu.jpg)
![Edit song details: title, artist, album, year, genre and track number, each with Revert](docs/img/edit-details.jpg)
![Track details: MP3, 320 kbps, 44.1 kHz stereo, 8 MB, its location and a volume adjustment slider](docs/img/track-details.jpg)

### 7. Playlists

**Playlists → New playlist** makes an empty playlist; **⋯ → Add to playlist** fills it. Open a playlist to **Play**, **Rename**, **Export…** (a standard `.m3u8` file other players can open) or **Delete** it, and use ↑ / ↓ to reorder songs. **Import playlist…** reads `.m3u8` and `.m3u` files and matches them to songs already in your library. Deleting a playlist never deletes music.

![An open playlist with Play, Rename, Export and Delete, and up / down arrows on each song](docs/img/playlist.jpg)

### 8. rushio.fm: live radio from around the world

**rushio.fm** in the left strip opens live radio. **Explore** has shelves such as *World famous*, *Japanese jazz*, *Lo-fi & chill*, *Bollywood & Hindi*, *From Nepal*, *K-pop*, *Rock*, *Electronic*, *Classical* and *News & talk*. **Search stations worldwide** finds any station in the radio-browser.info directory. Click a station to play it, heart it to keep it under **Saved**, and use the record's play, stop and volume controls. Only one station plays at a time, and closing rushio.fm stops the radio.

![rushio.fm: a record player on the left, and shelves of world-famous and Japanese jazz stations on the right](docs/img/radio.jpg)

### 9. Ask Valor

The **Ask Valor** tab under the logo opens a chat that understands player commands: *play &lt;song, artist or album&gt;*, *pause*, *resume*, *next*, *previous*, *what's playing*, *how many songs*, *shuffle on/off*, *leveling on/off*, *crossfade 2/4/6/off* and *sleep mode*. Type *help* for the list. It works fully offline; nothing you type leaves your PC.

![Ask Valor answering "what's playing" and "help"](docs/img/ask.jpg)

### 10. Sleep mode

The record in the bottom-left corner turns the whole window into one turning record with the song name and simple controls, which fade away when the mouse rests. Music keeps playing. Press **Esc** or **Wake up** to come back.

![Sleep mode: a large spinning record showing About You by The 1975, with previous, play and next](docs/img/sleep-mode.jpg)

### 11. Make it yours: Settings

The gear at the top right opens **Settings**:

- **Media folder & data:** where Rushio keeps its copies (change it, or open it), and where the database lives.
- **Local wallpaper:** any image or a muted, looping video as the background; **Restore Default** brings back the built-in video. **Live Motion** (top bar) or *Still-background mode* pauses it.
- **Themes:** *Koi Amber*, *Deep Jade* or *Crimson Vinyl*.
- **Appearance:** wallpaper dimming, panel opacity, compact or comfortable spacing, your own accent color and vinyl color, and a high-contrast mode.

![Settings: media folder and data, local wallpaper with Choose Wallpaper and Restore Default, and the three themes](docs/img/settings-library.jpg)
![Settings: themes, wallpaper dimming, panel opacity, density, accent and vinyl color, still-background mode and contrast](docs/img/settings-appearance.jpg)

- **Playback:** *Volume leveling* plays songs at a similar loudness (using ReplayGain tags and each song's own adjustment); *Crossfade* blends songs together over 2, 4 or 6 seconds.
- **Window:** *Tray controls* add a Rushio icon by the clock with play/pause and next. **F11** toggles fullscreen.
- **Spotify account (optional):** connect your own Spotify developer app (its owner needs Spotify Premium, a Spotify rule) to import whole playlists instead of the first 100 songs. The steps are shown right there.
- **Keyboard shortcuts:** Space play/pause; ← / → seek 5 s; Ctrl + ← / → previous / next; Ctrl + ↑ / ↓ volume; Ctrl + F or / search; Esc close. Windows media keys and the Windows media flyout work too.

![Settings: volume leveling, crossfade, tray controls and the optional Spotify account](docs/img/settings-playback.jpg)

## For developers

Requires Node.js 24 and npm. For `npm run dist:portable`, yt-dlp and FFmpeg must be installed (`winget install yt-dlp.yt-dlp Gyan.FFmpeg`) or already placed in `vendor\bin\`: the build copies them into the app (see `scripts/vendor-tools.mjs`). `vendor/` is never committed.

**Publishing a release:** push a tag such as `v1.0.1`. The *Release* workflow (`.github/workflows/release.yml`) runs the tests, downloads the current yt-dlp and an FFmpeg GPL build, builds the portable `.exe` with that version number, and attaches it to a GitHub Release. The *CI* workflow tests, lints and builds every push and pull request.

### Quick start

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
| Database (tracks, favorites, playlists, queue and last position, settings, wallpaper choice, listening history) | `%APPDATA%\Valor\data\valor.db` (SQLite) |
| Database backups made before schema upgrades | `%APPDATA%\Valor\data\valor.db.bak-v<N>` |
| Cover-art cache (safe to delete; rebuilt from the music files at next start) | `%APPDATA%\Valor\data\covers\` |
| Album artwork you chose yourself (copies of your images) | `%APPDATA%\Valor\data\artwork\` |
| Chromium/Electron internals | `%APPDATA%\Valor\` (other subfolders) |
| **Managed media folder** (default) | `%USERPROFILE%\Music\Valor\` |
| ├ imported music | `…\Valor\Music\` (folder imports keep their sub-folders; migrated tracks go in `Music\From Browser\`) |
| └ wallpapers | `…\Valor\Wallpapers\` |

You can change the media folder in **Settings → Media Folder & Data**. The change applies to new imports. Files Valor has already copied stay where they are and keep playing. Settings shows every path above, using the real values for your PC.

Full audio, video and wallpaper files are never stored in the database or in IndexedDB. The database holds only paths and metadata.

## How importing works

* **Import Music** imports one or more files. **Import Folder** imports a folder and everything under it.
* **Drag and drop:** drag audio files from File Explorer onto the window. A drop target appears, the files go through the same importer (checks, duplicates, progress), and the summary lists each file as imported, already in the library, or failed with the reason. Nothing starts playing. Dropped *folders* are not imported: the summary says so, so use **Import Folder** for those.
* Supported formats: MP3, M4A/AAC, FLAC, WAV, OGG/OGA/Opus and WebM audio. Each file's first bytes are checked, so a corrupt or renamed file is reported as failed instead of being added.
* Each file is **copied** into the managed folder. The original is only ever read; it is never modified, moved or deleted. A name clash never overwrites a file: the copy becomes `name (1).mp3`, and so on.
* **Duplicates** are detected by a SHA-256 hash of the file contents. The same song under a different name or in another folder is skipped.
* Progress is shown while importing, with a Cancel button. At the end a summary lists how many files were imported, skipped as duplicates, unsupported, or failed, with the reason for each failure.
* Title, artist, album, duration and embedded cover art are read from the tags (ID3v1/v2, FLAC/Vorbis comments, MP4). When tags are missing, Valor uses the file name, `Unknown Artist`, `Unknown Album` and a default cover. If the tags have no duration, Valor measures it in the background.
* **Removing a track** asks which of two separate actions you want:
  * *Remove from library* only deletes the database entry. Valor's copy stays in the media folder. For 2 minutes the message shows **Undo**, which puts the entry back with its favorite, playlist positions and edited details.
  * *Remove and delete Valor's copy* also moves Valor's copy to the Recycle Bin.

  Neither action ever touches your original file.

## Add from YouTube (MP3)

**FROM YOUTUBE** (next to Import Folder) saves the audio of one YouTube video as an MP3 and adds it to your library, in the media folder under `Music\YouTube\`.

* The portable `.exe` includes **yt-dlp** and **ffmpeg** (in `resources\bin`, with their licences in `resources\licenses`), so nothing needs installing. When running from source without them in `vendor\bin`, Valor falls back to copies on `PATH` or in winget's `%LOCALAPPDATA%\Microsoft\WinGet` folders. For YouTube's JavaScript checks yt-dlp runs Valor's own executable as its Node.js runtime, so Node.js does not need to be installed. Downloads use IPv4 with a 30-second network timeout, because some networks' IPv6 routes to YouTube make yt-dlp hang. If they are missing, Valor says so and downloads nothing. YouTube changes often break older yt-dlp versions; when downloads start failing, get the newest Valor release (each release bundles the current yt-dlp).
* Only single-video links are accepted: `youtube.com/watch?v=…`, `youtu.be/…`, `/shorts/…`, and `m.` and `music.` links. Valor rebuilds a clean link from the video ID, so playlist parameters and anything else in the pasted text are dropped. yt-dlp is started directly, never through a shell, with your yt-dlp config files ignored.
* The download goes to a private temporary folder, which is deleted afterwards. The MP3 then goes through the normal import: duplicate check, metadata and cover art (the video thumbnail is embedded).
* Progress is shown in the import bar, and **Cancel** stops yt-dlp and ffmpeg.
* Only download content you have the right to keep, such as your own uploads, Creative Commons music, or material you have permission to save. Downloading may be against YouTube's Terms of Service.

## Add from Spotify (songs, albums, playlists)

**FROM SPOTIFY** takes a Spotify song, album or playlist link (in Spotify, **Share → Copy link**) and adds each song to your library as an MP3, under `Music\Spotify\<playlist or album name>\`.

* **Where the audio comes from.** Spotify's own audio is DRM-protected, and Valor does not download it or try to get around that. Valor reads the public song list (title, artists, length) from Spotify's embed page, with no login or API key. Then, for each song, it uses yt-dlp to search YouTube and downloads the first result whose length is within about 10 % (at least 20 s) of the Spotify length. Usually this is the official upload, but sometimes it is a different version.
* Songs keep Spotify's title and artist names. Album names are known only for album links. Cover art is the YouTube thumbnail.
* Songs whose title and artist are already in your library are skipped without downloading, so running the same playlist again only fetches what is new or failed. A song with no good match is listed in the result, and the rest continue.
* **Playlist size.** Without signing in, Spotify shares only the first **100** songs of a playlist. Valor reads the real song count and tells you when a playlist was cut short, for example *first 100 of 150*. To get whole playlists, connect a Spotify account (below).

### Optional: connect a Spotify account for whole playlists

**Settings → Spotify Account** lets From Spotify read every song of a public playlist, plus your own private and collaborative ones. Setup takes about two minutes:

1. Open developer.spotify.com/dashboard, sign in and choose **Create app**. Spotify requires the app owner to have **Premium**, and a personal app can be used by the owner and up to 5 added users.
2. Add the Redirect URI exactly as Settings shows it: `http://127.0.0.1:43721/callback`. Tick **Web API** and save.
3. Copy the app's **Client ID** into Valor and click **Connect Spotify**. Your browser opens Spotify's own sign-in page. Approve it, and Valor shows *Connected as …*.

How it works and what is stored:

* The sign-in uses Authorization Code with PKCE, so **no client secret** is needed and none is stored. Valor asks only for permission to read playlists (`playlist-read-private playlist-read-collaborative`).
* The refresh token is encrypted with Windows DPAPI (Electron safeStorage) before it is saved in Valor's database. Tokens never reach the interface. **Disconnect** deletes the stored token. To fully revoke access, also remove Valor under *Apps* in your Spotify account settings.
* During sign-in, Valor listens briefly on 127.0.0.1 port 43721 (this computer only) for Spotify's redirect. It rejects responses that don't match the sign-in it started and stops listening after 5 minutes.
* **Spotify-owned editorial playlists** (for example *All Out 80s* or *Today's Top Hits*) cannot be read through Spotify's API by any app. They stay limited to their first 100 songs, and Valor says so.
* If the sign-in expires or Spotify refuses a playlist, Valor falls back to the public 100-song list and explains why.
* It needs the same yt-dlp and ffmpeg as the YouTube import. Songs download one at a time, so a large playlist takes a while. Progress shows *n of m* with the current song, and **Cancel** stops cleanly.
* Only download music you have the right to keep. This may be against the Terms of Service of Spotify and YouTube.

## Wallpaper

**Settings → Choose Wallpaper** accepts an image (JPG, PNG, WebP, GIF, AVIF, BMP) or a video (MP4, M4V, WebM, OGV, MOV). The file is copied into `Wallpapers\`. Videos play muted and loop.

* **Still-background mode** pauses video and follows Windows' reduced-motion setting.
* **Restore Default** brings back the built-in video wallpaper. Your copied wallpaper stays in the folder.
* If the wallpaper copy goes missing or cannot be decoded, Valor shows the default pond and explains why.

## Playing music

* **Queue.** Playing a song queues the list you started it from (as currently filtered and sorted). Use **⋯ → Play next** or **⋯ → Add to queue** on any song. The **Now Playing** view (queue button in the player dock, or click the current-track bar) shows large artwork and the full queue, where you can jump to, reorder, remove or clear songs.
* **Shuffle and repeat.** Shuffle randomises the rest of the queue and restores the original order when switched off. Repeat cycles *off → all → one*. Active modes are highlighted in the mint accent; repeat-one shows a 1.
* **Previous** restarts the song if more than 3 seconds have played; otherwise it goes to the previous song.
* **Restore.** The queue, current song, position, shuffle and repeat are saved (also when the window closes) and restored on the next start, paused, so nothing plays unexpectedly.
* **Sleep timer** (Now Playing): 15/30/45/60 minutes, or *end of this track*.
* **List or cards.** The Songs tab has a **List | Cards** switch next to Sort: a compact table, or larger glass cards with artwork and format. The choice is remembered.
* **Sleep mode.** Click the red record in the bottom-left corner. The window becomes one turning record with the song name; the controls fade out after 3 seconds without mouse movement. **Esc** or **Wake up** returns. Music keeps playing throughout.
* **Ask Valor.** The small tab under the wordmark opens a chat that understands player commands: *play &lt;song, artist or album&gt;*, *pause*, *resume*, *next*, *previous*, *what's playing*, *how many songs*, *shuffle on/off*, *leveling on/off*, *crossfade 2/4/6/off*, *sleep mode*, *help*. It is a simple offline command reader, not an AI: nothing you type leaves the PC.
* **Windows media keys and the Windows media flyout** (System Media Transport Controls) show the title, artist, album and artwork, and support play/pause, next and previous. This was checked on Windows 11 by reading the session through the Windows media API.

### Folders and equalizer

The top of the main screen shows **Folders** and the **Equalizer** side by side. They stack below 620 px of window width.

* **Folders** lists where your music came from: each imported folder by its original name, plus *Individual imports*, *YouTube*, *Spotify · <playlist>* and *From Browser*, with a track count. Choosing one filters the song list, and the *Folder: …* chip clears the filter. The label is saved with each track when it is imported, so it stays correct if you later move or rename the original folder, and Valor never rescans it. Full paths are not shown. Folder imports still keep their subfolders inside Valor's media folder (`Music\<folder>\<subfolders>\`).
  * Songs imported before this version were labelled once, on first start, from where their copies sit in Valor's media folder. A database backup (`valor.db.bak-v4`) is made first.
* **Equalizer.** Six bands (60 Hz, 230 Hz, 910 Hz, 3.6 kHz, 8 kHz, 14 kHz, ±12 dB) process the playing audio through Web Audio. It has presets (Flat, Bass boost, Vocal, Treble boost, Rock, Acoustic), an **On/Off** switch (bypass) and **Reset to flat**. The sliders work with the mouse and with arrow keys. Moving a slider switches to *Custom*. Settings are saved and restored on the next start.
  * To avoid clipping, Valor lowers the overall level by the largest boost plus 1 dB. A boosted preset therefore sounds slightly quieter overall, while the boosted bands are louder relative to the rest.
* Still/live background: the **Live Motion** chip in the header and the setting in **Settings** (the gear at the top right).

### Volume leveling and crossfade

Both are in **Settings → Playback** and are off by default.

* **Volume leveling** plays songs at a similar loudness. It uses the ReplayGain track gain in the file's tags (MP3 ID3 `TXXX`, FLAC, Ogg Vorbis and Opus comments, M4A freeform tags), never boosting a song past its tagged peak. Songs without tags can get a per-song **Volume adjustment** (−12 to +6 dB) in **⋯ → Track details…**, with **Reset**. A limiter just under full scale prevents clipping while leveling is on. Audio files are never changed. The equalizer and volume slider work as before.
* **Crossfade** (2, 4 or 6 s) blends the end of a song into the next when the song changes by itself. Pausing, seeking, Next/Previous and picking another song never crossfade, and stop a crossfade in progress. There is no crossfade at the end of the queue, with *repeat one*, or when the sleep timer is set to stop after the current song. Each song keeps its own leveling through the fade.

### Window and tray

* Valor remembers the window's size, position and maximized state. If that spot is no longer on any screen (for example, a monitor was unplugged), the window opens centered on the main screen. Minimum size is 720 × 560.
* **Settings → Window → Tray controls** (off by default) shows a Valor icon in the notification area while the app is open. Its menu has Show Valor, Play / Pause, Next track and **Quit Valor**. Closing the window always quits Valor, and Valor never starts with Windows.

### Keyboard shortcuts

Ignored while you type in a text field. Space is also left alone when a button has focus, so it presses that button as usual.

| Key | Action |
| --- | --- |
| Space | Play / pause |
| ← / → | Seek back / forward 5 s |
| Ctrl + ← / → | Previous / next song |
| Ctrl + ↑ / ↓ | Volume up / down 5 % |
| Ctrl + F or / | Focus search |
| Esc | Close menus and Now Playing |

## Library tools

* **Favorites.** Use the heart on a song row or in Now Playing, then filter with **Favorites**.
* **Recently added / Recently played.** These are filters in Songs (newest 50). *Recently played* counts only real listening, the same as the dashboard.
* **Sort.** Library order, title, artist, album, duration or date added. Albums and Artists open a filtered song list. Search matches title, artist, album and file name.
* **Playlists** (Playlists tab): create, rename, delete, play, reorder (↑/↓) and remove songs. Add songs with **⋯ → Add to playlist**. A playlist stores only song references, so deleting one never deletes music, and removing a song from the library also removes it from playlists.
* **Album artwork.** Each album shows one cover everywhere: rows, album cards, the player dock and Now Playing. Valor uses the art embedded in the album's first-imported track that has art, so tracks without their own art still match their album. **⋯ → Change album artwork…** lets you pick your own image. It is copied into Valor's data folder and never written into your music files. **Reset album artwork** goes back to the embedded art. Music with no art at all gets a neutral *no artwork* tile, never the Valor logo.
* **Edit details.** **⋯ → Edit details…** changes title, artist, album, year, genre and track number. Edits are stored in Valor's database and shown everywhere (rows, albums, artists, search, player). The audio file and its tags are never rewritten. **Revert** on each field goes back to the value from the file.
* **Track details.** **⋯ → Track details…** shows the format, codec, bitrate (marked *average* for variable-bitrate files), sample rate, channels, bit depth, file size, ReplayGain and the file's location. Values a file does not state are left out.
* **Playlist files (.m3u8).** **Playlists → Import playlist…** reads `.m3u8` or `.m3u` files and makes a new playlist of the songs already in your library, matched by path, then file name, then the "Artist - Title" line. Songs that cannot be matched are listed and skipped; no files are copied, changed or deleted. **Export…** on an open playlist saves a standard extended M3U8 (UTF-8, absolute paths, in order) that other players can open.
* **Missing files.** A row whose file was moved or deleted is marked, and offers **Locate** (also in **⋯ → Locate file…**), which copies the file you pick back into the media folder. Re-importing works too.
* **Remove from library…** asks whether to keep Valor's copy or move it to the Recycle Bin. Your original file is never touched.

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
3. The result says *complete* only if every track was imported or was already present. Favorites and playlists did not exist in the browser version, so there is nothing of theirs to migrate. The queue starts empty. A cancelled or partly failed run is reported as **not complete**. Running it again is safe and finishes the rest.

Your browser data is never deleted. It stays in the browser until you clear it yourself, after you have checked the desktop library.

If export isn't possible (Firefox and Safari cannot write folders), use a current Chrome or Edge. Or import your original music files directly with **Import Music** or **Import Folder**, which gives the same result.

## Security design

* Valor goes online only for features you use: **From YouTube** / **From Spotify** downloads (done by yt-dlp; Spotify track lists are read from open.spotify.com), lyrics for songs without local lyrics (lrclib.net), and the radio (the radio-browser.info directory and the stations you play). All of it runs in the main process; the page itself loads nothing from the network.
* The radio relay only reaches public internet addresses: every request and every redirect hop is checked after DNS resolution, so a station listing cannot point Valor at your router or other devices on your network. It passes through audio (streams) and images (logos) only.
* The renderer runs with `contextIsolation: true`, `nodeIntegration: false` and `sandbox: true`. It loads only the bundled `dist/index.html`, under a strict Content-Security-Policy. New windows, navigation away from the app and all permission requests (camera, microphone, location, notifications…) are refused.
* The preload script exposes a small, typed `window.valorAPI` (see `electron/lib/valor-api-types.ts`). It gives no access to `ipcRenderer`, `fs` or Node.js.
* Files and folders are chosen in native dialogs opened by the main process. The one exception is drag-and-drop, where the main process re-checks every dropped path (absolute, a regular file, audio signature) before importing a copy. IPC requests are checked for sender origin, argument type and value range, and preferences are validated field by field.
* The optional Spotify sign-in uses PKCE (no client secret), a loopback-only callback with a random `state`, and stores the refresh token encrypted with Windows DPAPI.
* Media is served through the custom `valor://` protocol, which carries a track ID rather than a path. The main process looks the ID up in the database and serves the file with HTTP range support, so seeking works.
* Only one copy of Valor can run at a time, so two processes never write the database at once. Each database write goes to a temporary file that is then renamed into place. Writes are batched (about 0.3 s) and flushed when Valor quits.
* Album-artwork images you choose are checked by file signature (JPG, PNG, WebP or GIF, at most 25 MB) before they are copied.

## Project layout

```
electron/main.ts            window, dialogs, IPC handlers
electron/preload.ts         typed bridge (window.valorAPI)
electron/lib/db.ts          SQLite (sql.js) schema, migrations, queries, stats
electron/lib/media.ts       validation, hashing, copying, metadata ingest
electron/lib/migration.ts   browser-export migration, wallpaper install
electron/lib/protocol.ts    valor:// media protocol and the radio relay
electron/lib/youtube.ts     YouTube link validation and yt-dlp runner
electron/lib/spotify.ts     Spotify link parsing, public track lists, full playlists via the Web API, YouTube match search
electron/lib/spotifyAuth.ts Optional Spotify sign-in (PKCE, loopback redirect, token refresh)
electron/lib/metadataParser.ts  Node port of src/audio/metadataParser.ts
electron/test/core.test.js  self-checks (npm test)
src/player/queue.ts         queue, shuffle and repeat logic (tested by src/player/queue.test.ts)
src/components/NowPlaying.tsx  Now Playing view, queue editor, sleep timer, name dialog
src/audio/equalizer.ts      6-band Web Audio equalizer (one graph per <audio>, never rewired)
src/components/Equalizer.tsx, FoldersPanel.tsx  equalizer and Folders panels
scripts/dev-desktop.mjs     dev runner (Vite and Electron)
src/                        React UI (shared by browser and desktop builds)
src/storage/storageService.ts  the only place the UI touches storage
```

## Known limitations

* The `.exe` is unsigned (see above), so Windows SmartScreen warns on first run.
* The bundled yt-dlp ages: YouTube downloads may break until a newer Valor release ships a newer yt-dlp.
* The portable `.exe` unpacks itself to `%TEMP%` on every start (that is how electron-builder's portable target works). The archive is stored uncompressed so this takes about 1 s instead of about 6 s; the cost is a larger file (about 326 MB instead of about 116 MB). Measured on a 4-track library: window shown at about 1.6 s, library ready at about 1.8 s (warm). With 3,000 tracks: about 2.1 s and 2.9 s.
* Long song lists render 200 rows at a time and add more as you scroll.
* sql.js keeps the database in memory and rewrites the whole file on each change. This is fine for personal libraries of tens of thousands of tracks.
* Changing the media folder does not move files that were already imported.
* Database writes are batched. If Windows kills Valor within about 0.3 s of a change, that change can be lost. Imported files stay in the media folder and can be re-imported, and duplicates are skipped.
* Favorites, playlists and Recently played exist only in the desktop app, not in the legacy browser build.
* Without a connected Spotify account, Spotify imports get at most 100 songs per playlist. Editorial playlists are always limited to 100. The public embed page and Spotify's developer rules (Premium, 5 users per app) can change at any time.
* Valor does not send the playback position to Windows, so the media flyout has no seek bar.
* Some formats, such as `.mov` video and certain AAC variants, depend on what Chromium can decode. Files that cannot be played show a clear error.

## License

MIT, see [LICENSE](LICENSE). The bundled yt-dlp (The Unlicense) and FFmpeg (GNU GPL v3) keep their own licences, shipped in `resources\licenses` inside the app.
