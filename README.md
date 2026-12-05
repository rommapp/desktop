# RomM Desktop

A desktop shell for [RomM](https://github.com/rommapp/romm) that runs your
server's own web interface in a native window and launches games in a locally
installed emulator instead of an in-browser core.

It has no interface of its own. Other desktop clients talk to the RomM API and
rebuild the browsing experience; this loads the frontend your server already
serves and adds one thing to it: a bridge that hands a game to a real emulator.

> **Early work in progress.** The launch path has not been tested against a
> real RetroArch install on macOS or Windows, and the surfaces listed under
> [Untested](#untested) have not been exercised at all.

## How this compares

| Option                                                                                              | Emulator runs | Interface                |
| --------------------------------------------------------------------------------------------------- | ------------- | ------------------------ |
| RomM emulator streaming                                                                             | On the server | RomM's own, in a browser |
| [Argosy, Grout, Playnite plugin](https://docs.romm.app/) (first party)                              | Your device   | Their own, per platform  |
| [romm-client](https://github.com/chaun14/romm-client), [RomMix](https://github.com/leclercb/rommix) | Your machine  | Their own                |
| RomM Desktop                                                                                        | Your machine  | RomM's own, at runtime   |

The API clients own their interface, which makes them independent of RomM's
frontend but leaves them reimplementing it. This takes the opposite trade. For
save syncing, offline mode, or a non-desktop device, check those projects first.

## How this relates to RomM

This repository contains no RomM code. It loads your server's frontend at
runtime and injects one global, `window.rommNative`, whose shape is defined in
`src/shared/types.ts`; RomM's own UI feature-detects it. So the "Play natively"
button ships with the server, a server without the integration renders in a
normal window, and there is no version lock between the two.

## Requirements

- A reachable RomM server running a version whose frontend ships the native
  play route. A server without it still loads, just with no way to reach the
  bridge.
- An emulator. RetroArch is autodetected, the shell offers to fetch its
  installer if you have none, and missing cores are downloaded on demand;
  anything else is configured by hand.

## Running it

```bash
npm install
npm run dev
```

On first launch it asks for your server address, then loads it. Log in exactly
as you would in a browser. Device pairing is required for native play;
browsing keeps its own session.

| Flag      | Effect                                                              |
| --------- | ------------------------------------------------------------------- |
| `--pair` | Pair this desktop with the configured server using a client token |
| `--unpair` | Remove the local pairing for the configured server |
| `--setup` | Reopen the server-address window to correct a mistyped address      |
| `--spike` | Inject a test panel, for a server without the RomM-side integration |

Pass these through npm with a `--` separator, or npm takes them as its own
config and the app never sees them:

```bash
npm start -- --setup
```

`--spike` is throwaway scaffolding carrying a hardcoded slice of RomM's
platform/core map. Delete `src/main/spike.ts`, `src/main/spike.test.ts` and the
`installSpike` wiring in `src/main/window.ts` once the launch path has been
judged on real hardware.

## Signing in

A username and password work as they do in a browser. OIDC and SSO get a window
of their own, since the identity provider is off-origin while the main window is
confined to your server; it shares the session and closes once the flow lands
back on your server.

Logging out is handed to your browser. RomM clears its own session before
returning your provider's end-session URL, so you are signed out of RomM either
way; whether your provider's session ends depends on the browser that URL opens
in.

### Pairing this desktop

Native play and background transfers require a paired client token. After you
configure a server, the shell opens the local pairing window if no usable
credential is stored. Open its link and approve the code in RomM. Closing the
window cancels polling; you can restart with `npm start -- --pair` (or pass
`--pair` to the packaged app) to try again. Codes expire after ten minutes.

The requested scopes cover profile identity, ROM/platform/firmware reads,
asset reads/writes, device reads/writes and play-session writes. Review them
in RomM before approval and keep `me.read` so the token's account can be
verified. Approval creates a device-bound client token, using the same install
identifier when you re-pair. RomM's client-token settings can revoke it.

Credentials are encrypted with Electron's OS-backed `safeStorage`, stored under
`pairings/` beside the config, one ciphertext file per server origin. They are
never put in `desktop-config.json`, the preload bridge or the browsing page.
Native play requires a working OS keychain. Linux's insecure `basic_text`
backend is refused. Missing, unreadable or expired credentials produce a setup
error instead of falling back to browser cookies. Use HTTPS for remote servers.

Before native work starts, the shell verifies the browser's account and the
paired token. A different signed-in account blocks native play until you sign
in as the paired owner or re-pair. An explicitly signed-out window can use the
paired account; an unknown identity or unreachable server blocks native work.
Each launch keeps its selected session through exit work, even if the browsing
window later signs out or changes accounts. Native requests strip cookies and
send their bearer only to that server's `/api/` routes, including on redirects.
The browsing UI still requires its own login.

Run with `--unpair` to remove the local credential. Removal does not wait for
the remote page to load; if pairing is already running, removal follows it
when it completes or is cancelled. Native play is then disabled until pairing
is completed again. Existing runs retain their original session until exit.
Revoke the token in RomM too to remove server-side access. On the next startup,
the shell offers pairing again if the credential is missing.

Browser-session expiry affects the browsing UI, while revoked or expired
client tokens require `--pair` to reconnect native requests. Native failures
do not reload a valid browsing session or retry with its cookies. Pairing does
not add an offline UI or keep the app running after quit.

## Using a controller

RomM's own interface handles controller navigation, so the shell adds none.
`/settings/controller-debug` shows whether the input system can see your pad.

The Gamepad API is restricted to secure contexts, a browser rule rather than a
shell one: `https://` or `http://localhost` works, a plain `http://192.168.x.x`
fails silently. Quitting the emulator brings the window back to the front.

## Untested

The in-browser emulators (EmulatorJS, Ruffle, js-dos, PICO-8) are untested
in this shell and worth exercising.


[Multi-disc games](#multi-disc-games) have unit tests over disc selection, the
playlist, which emulators are handed one, and booting a single picked disc, but
no real disc set has been launched through an emulator yet.

The [savestate](#savestates-synced-with-romm) restore has unit tests over what
it decides, but no state has come back down from a live server into a real
emulator's slot menu yet.

### File downloads

Downloads started from RomM’s page use Electron’s save dialog. While a
transfer runs, the window title and taskbar show progress (indeterminate when
the server supplies no length). On completion, a dialog shows the saved path
and offers to reveal it in the file manager. Interrupted transfers report a
failure; cancelling the save dialog or transfer is silent. API downloads that
return HTML instead of an asset are refused with a prompt to sign in again.

These downloads are ordinary files in the location you choose. They do not
populate the launch cache or start an emulator. Live-server downloads still
need exercising in this shell.


### Checking pairing locally

The normal typecheck, unit tests, lint and build cover the protocol, storage and
account-selection policy. An additional Electron check uses local HTTP fixtures
and synthetic credentials:

```bash
npm run build
npx electron scripts/check-pairing.cjs
```

For a headless Linux runner, add `--ozone-platform=headless --disable-gpu` before
the script path. The check exercises both native transports, redirect blocking,
cookie isolation, the local pairing window's public-code-only DOM, token
exchange and persistence. It substitutes an authenticated-encryption fixture
for the OS keyring. Real-server approval and OS-keychain behavior still need
verification on supported desktop platforms.

## Configuration

Config lives in `desktop-config.json` in Electron's `userData` directory:

| Platform | Path                                          |
| -------- | --------------------------------------------- |
| Linux    | `~/.config/romm-desktop/`                     |
| macOS    | `~/Library/Application Support/romm-desktop/` |
| Windows  | `%APPDATA%\romm-desktop\`                     |

It is re-read whenever it changes on disk, so an edit takes effect on the next
launch attempt without a restart.

The file holds only what you set. A path left `null` is detected again on every
read and never written back, so an emulator installed, moved or removed later
is noticed rather than pinned to wherever it was first found. What detection
settled on is in the log whenever the settings are opened.

| Key                        | Default            | What it does                                                                     |
| -------------------------- | ------------------ | -------------------------------------------------------------------------------- |
| `retroarchPath`            | autodetected       | RetroArch executable, for an install somewhere unusual                           |
| `retroarchCoresPath`       | derived from above | Cores directory                                                                  |
| `preferredCores`           | none               | [Your core order per platform](#choosing-a-core)                                 |
| `autoInstallCores`         | `true`             | [Fetch a missing core](#missing-cores) from the libretro buildbot                |
| `offerRetroArchInstall`    | `true`             | Offer RetroArch's installer when nothing is installed                            |
| `useDetectedEmulators`     | `true`             | Use [detected](#detected-standalone-emulators) PCSX2, Dolphin, RPCS3, Cemu       |
| `offerStandaloneInstall`   | `true`             | Offer to fetch those when they are missing                                       |
| `emulators`                | none               | [Your own platform-to-command rows](#your-own-emulator-rows)                     |
| `platformEmulators`        | none               | [Your pick per platform](#choosing-an-emulator-per-platform), written by RomM's settings page |
| `emulatorsBasePath`        | none               | [A frontend's emulator folder](#frontend-emulator-folders), and the root for relative `command` values |
| `standaloneDataPaths`      | none               | [A standalone emulator's user folder](#standalone-emulator-saves), by id         |
| `libraryPath`              | none               | [Library root](#local-library), to launch in place instead of downloading        |
| `cachePath`                | `rom-cache`        | [ROM cache](#rom-cache) directory                                                |
| `cacheLimitBytes`          | 20 GB              | Cache size before LRU eviction                                                   |
| `saveDataPath`             | `save-data`        | [Save and state](#save-data) directories                                         |
| `syncSaves`                | `true`             | [Move saves to and from RomM](#saves-synced-with-romm) around a launch           |
| `syncStates`               | `true`             | [Move savestates to and from RomM](#savestates-synced-with-romm) around a launch |
| `syncMemoryCards`          | `true`             | [Keep PS2 and GameCube cards in step with RomM's card library](#romms-memory-card-library) |
| `syncScreenshots`          | `true`             | [Upload RetroArch captures](#screenshots-sent-to-romm) after exit                  |
| `acceptRemoteInstalls`     | `true`             | [Claim queued installs](#queued-device-installs) while the app runs              |
| `retroarchAutosaveSeconds` | `10`               | How often RetroArch is asked to write the save, at least 6s; `0` leaves it alone |
| `logEmulatorOutput`        | `false`            | [Repeat the emulator's own log](#when-a-save-does-not-sync) in the shell's       |
| `trackPlaySessions`        | `true`             | [Report how long you played](#play-sessions-reported-to-romm) to RomM            |
| `minPlaySessionSeconds`    | `60`               | Shortest run that counts as having played something                              |
| `deviceId`                 | set by the shell   | This machine's row in RomM's device list                                         |
| `useRommFirmware`          | `true`             | [Mirror RomM's firmware library](#firmware-from-romm)                            |
| `biosPath`                 | `bios`             | Where that mirror lives                                                          |
| `fullscreen`               | `false`            | Open the main window with no title bar, for a TV or cabinet                      |

The three unset paths default to directories beside the config file.
`cachePath`, `saveDataPath` and `biosPath` must not contain one another -- the
shell refuses a launch when any two overlap, since eviction and the firmware
mirror each delete whole directories.

With `fullscreen` on, the setup window stays windowed regardless. F11 toggles
fullscreen at runtime on Windows and Linux, Control Command F on macOS.

### RetroArch

RetroArch and its cores directory are detected from the usual install locations:
standard packages on Linux and macOS, and on Windows the portable
`C:\RetroArch-Win64` layout, both Program Files directories, the per-user
Programs directory, scoop, Steam, and the copy a [frontend](#frontend-emulator-folders)
bundles. Anywhere else -- notably a drive other than C: -- needs
`retroarchPath`, pointed at the executable, or the frontend's folder chosen as
`emulatorsBasePath`; the cores directory is derived from its parent.

With nothing installed and nothing configured, the shell offers once on startup
to fetch RetroArch's installer and open it, keeping it in `installers` beside
the config; it never installs anything itself, and Linux is pointed at the
download page instead.

Locations are re-probed on every launch attempt, so nothing needs restarting. A
RetroArch that has never been run has no cores directory, so the shell falls
back to where that directory belongs on your platform -- for a detected install
only; a hand-configured one, Flatpak included, still needs `retroarchCoresPath`.

#### Choosing a core

RomM's map names the cores that will play a game, in its own order, and the
first one installed wins. It has no opinion about which of them
[RetroAchievements recognises](https://docs.retroachievements.org/general/emulator-support-and-issues.html).
`preferredCores` puts your choice at the front, for resolving and downloading
alike:

```json
{
  "preferredCores": {
    "psx": ["mednafen_psx_hw", "swanstation"],
    "saturn": ["mednafen_saturn"],
    "3ds": ["azahar"]
  }
}
```

A core named here is honoured even when the frontend never offered it, and
nothing is narrowed away. One that cannot be resolved falls through to RomM's
suggestion rather than costing you a launch. Achievements themselves are
RetroArch's business -- log in under its own Settings.

#### Missing cores

A core that is not installed is fetched from the
[libretro buildbot](https://buildbot.libretro.com/) rather than failing the
launch -- the same build RetroArch's own core updater installs. Candidates are
tried in the frontend's order and the first one published for this machine wins.

Nothing is downloaded unless RetroArch is installed, the platform's emulator
loads a libretro core, the cores directory is known, no candidate is present,
and the buildbot publishes for this architecture. Set `autoInstallCores` to
`false` to fail the launch with the missing cores named instead.

The core must match the emulator's architecture rather than this shell's, so an
x86_64 RetroArch under Rosetta on Apple Silicon is handed arm64 cores it cannot
load; install those through RetroArch's own updater.

### Detected standalone emulators

Some platforms need an emulator that is not a libretro core: RetroAchievements
recognises the standalone PCSX2 and Dolphin but not their cores, and libretro
has no core for PS3 or Wii U at all. All four are configurable under
`emulators`, but their executable names and arguments are not guessable, so the
shell looks for them where they land:

| Emulator | Platforms    | Looked for in                                                                    |
| -------- | ------------ | -------------------------------------------------------------------------------- |
| PCSX2    | `ps2`        | `/Applications`, Program Files, the per-user Programs directory, scoop           |
| Dolphin  | `ngc`, `wii` | the same, plus `/usr/bin` and `/usr/games` and its Flatpak on Linux              |
| RPCS3    | `ps3`        | the same, plus `/usr/bin` and `/usr/local/bin` and its Flatpak on Linux          |
| Cemu     | `wiiu`       | the same, plus `%LOCALAPPDATA%\Cemu`, which is where its own installer puts it   |

On Linux, PCSX2, RPCS3 and Cemu are also found as AppImages in
`~/Applications`, which is where EmuDeck and AppImageLauncher put them. All four
are found inside a [frontend's folder](#frontend-emulator-folders) too. Nothing
is written to your config.

A row you wrote yourself always wins, but a detected emulator beats a `*`
wildcard row. `useDetectedEmulators: false` switches the whole thing off, and
takes the download offer with it.

#### Frontend emulator folders

RetroBat, ES-DE and EmuDeck on Windows keep RetroArch and the standalone
emulators in one folder of their own, and the shell uses them as they are.

| Frontend | Found by itself in                                   | Folder names                                                  |
| -------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| RetroBat | `C:\RetroBat\emulators`                              | `retroarch`, `pcsx2`, `dolphin-emu`, `rpcs3`, `cemu`          |
| EmuDeck  | `%USERPROFILE%\emudeck\EmulationStation-DE\Emulators` | ES-DE's                                                      |
| ES-DE    | nowhere, since its portable folder can be anywhere   | `RetroArch-Win64`, `PCSX2-Qt`, `Dolphin-x64`, `RPCS3`, `cemu` |

Anywhere else, set `emulatorsBasePath` to the frontend's folder: its root
(`D:\RetroBat`), its emulators folder, EmuDeck's `emudeck` folder, or a single
emulator's own folder all work. A folder chosen this way outranks every
standard install location, so its RetroArch and emulators are the ones that
launch; a frontend at its default root ranks below them. Relative `command`
values in `emulators` rows also resolve against it.

You rarely need to type it. When a launch cannot find an emulator, the dialog
offering to fetch one (or RetroArch, when nothing is installed at all) also
offers "Choose an emulator folder…". The folder is checked before it is saved,
so one without the emulator the game needs is refused and says what it does
hold; one with it is saved and the game starts.

#### Offering to fetch one

When there is nothing to find, the platform is still reported as launchable and
pressing Play offers to fetch the emulator from the project's own release index.
The file is handed to the operating system, and the launch waits: install it the
way its project intends and the game starts on its own. Asked at most once per
emulator per run; `offerStandaloneInstall: false` never asks.

| Emulator | macOS                            | Windows                        | Linux    |
| -------- | -------------------------------- | ------------------------------ | -------- |
| PCSX2    | `.tar.xz`, opens Archive Utility | installer                      | Flatpak  |
| Dolphin  | disk image                       | `.7z`, opens in Explorer on 11 | Flatpak  |
| RPCS3    | `.7z`, one per architecture      | `.7z`                          | AppImage |
| Cemu     | disk image                       | installer                      | AppImage |

A macOS `.app` goes to Applications, where detection looks first, so those wait
like anything else. A Windows or Linux archive leaves a portable build wherever
you extract it, so the launch does not wait and you point at the executable
under `emulators` afterwards. An AppImage is made executable and shown in your
file manager rather than run. A machine a project does not build for is sent to
the download page.

Two things the shell cannot do for you. RetroAchievements wants Dolphin 2407-68
or newer for GameCube (2603a for Wii) with "Enable Dual Core (speedup)" off. And
RPCS3 boots a single file, so a PS3 title RomM keeps as a folder downloads as an
archive it cannot boot.

### Choosing an emulator per platform

RomM's **Settings > Desktop emulators** page, shown only inside this app, lists
what this machine has installed and what each platform will launch with, and why:
Auto, your pick, or a row you wrote in the config file. Choosing something there
is stored under `platformEmulators`, keyed by platform slug:

```json
{
  "platformEmulators": {
    "ps2": { "kind": "standalone", "emulatorId": "pcsx2" },
    "snes": { "kind": "retroarch", "core": "bsnes" }
  }
}
```

A platform with no entry is on **Auto**, so it keeps following what you install.
The order for one platform is:

1. A row for it under `emulators`, which always wins. The page shows the row and
   offers no choice that could not take effect.
2. Your pick. A standalone emulator is used even with `useDetectedEmulators` off.
   RetroArch skips a detected standalone emulator and a `*` row, and the core you
   picked goes ahead of `preferredCores`. A standalone emulator you picked that is
   not installed does not fail the launch: the platform launches as on Auto, and
   the page says the pick is waiting for an install.
3. A detected standalone emulator, then a `*` row, then RetroArch, as before.

A pick names an emulator and never a path or an argument, so the page cannot make
the shell run anything the config file does not already say it may. A core name
has to pass the same check as everywhere else, and an emulator has to be one that
serves the platform; a hand-edited entry that fails either is ignored. Custom
commands and their arguments stay in `emulators`.

"Locate RetroArch" on that page saves `retroarchPath`, and "Choose an emulator
folder" saves `emulatorsBasePath` (Windows only, see
[frontend folders](#frontend-emulator-folders)).

### Your own emulator rows

`emulators` maps a platform to any executable. `platformSlug` uses RomM's own
slugs (`snes`, `n64`, `ps2`); `*` is the fallback for any platform without an
entry of its own.

```json
{
  "emulators": [
    {
      "platformSlug": "ps2",
      "label": "PCSX2",
      "command": "/usr/bin/pcsx2",
      "args": ["-batch", "{rom}"]
    },
    {
      "platformSlug": "*",
      "label": "RetroArch (Flatpak)",
      "command": "/usr/bin/flatpak",
      "args": ["run", "org.libretro.RetroArch", "-L", "{core}", "{rom}"]
    }
  ]
}
```

Tokens are substituted per argv entry, so no shell is involved and paths
containing spaces need no quoting:

| Token          | Expands to                                                |
| -------------- | --------------------------------------------------------- |
| `{rom}`        | The cached, or in-place, ROM path                         |
| `{core}`       | The resolved libretro core path                           |
| `{saves}`      | This game's [save directory](#save-data)                  |
| `{states}`     | This game's save-state directory                          |
| `{savefile}`   | The save file inside `{saves}`                            |
| `{statefile}`  | The state file inside `{states}`                          |
| `{bios}`       | This platform's [firmware directory](#firmware-from-romm) |
| `{biosconfig}` | A generated RetroArch config naming `system_directory`    |

A token that cannot be resolved fails the launch with an explanation rather than
passing an empty argument. An optional `playlist` key says whether the emulator
boots an `.m3u`, which only affects [multi-disc games](#multi-disc-games). An
optional `emulatorId` (`pcsx2`, `dolphin`, `rpcs3` or `cemu`) says which
standalone emulator the row runs, so its
[saves are synced](#standalone-emulator-saves) from where that emulator keeps
them; a detected emulator carries one already.

Set `emulatorsBasePath` and a `command` can be relative to it, for a frontend
like RetroBat that keeps every emulator under one tree; an absolute `command` is
always used as given. The executable name is not guessable from the directory
name -- `pcsx2` holds `pcsx2-qt.exe` next to an `updater.exe` -- so list it:
`Get-ChildItem E:\RetroBat\emulators\<name> -Filter *.exe`.

```json
{
  "emulatorsBasePath": "E:/RetroBat/emulators",
  "emulators": [
    {
      "platformSlug": "ps2",
      "command": "pcsx2/pcsx2-qt.exe",
      "args": ["-batch", "-fullscreen", "{rom}"]
    }
  ]
}
```

### Local library

When the server runs on the same machine, downloading a ROM copies a file that
is already on local disk. Point `libraryPath` at the library root as this
machine sees it and the ROM is launched in place instead:

```json
{
  "libraryPath": "E:/library"
}
```

RomM reports each ROM's path relative to its own library root, so only the root
needs configuring. The download happens as usual whenever `libraryPath` is
unset, the file is not there, or its size does not match what the server
reports. [Save data](#save-data) goes to its own directory either way.

### Multi-disc games

A game split across discs is one ROM with several files on the server, and
asking for it as a single download returns an archive a multi-disc game cannot
boot out of. So a ROM the server reports as two or more disc images is fetched
as those individual files instead.

Discs are ordered by the number in their name (`Disc 2`, `disk 2`, `CD2`). A
sheet's tracks (`.cue`, `.gdi`, `.ccd`, `.mds`) are not discs but are fetched
beside it; a whole-disc image is never a track whatever it is named, so a `.chd`
beside a `.gdi` is its own disc while a bare `.bin` beside a `.cue` is a track.
A set shipping its own `.m3u` is handed that.

What the emulator is handed depends on whether it reads an `.m3u`:

|                                 | Handed         | Changing disc                                                   |
| ------------------------------- | -------------- | --------------------------------------------------------------- |
| RetroArch, Dolphin, DuckStation | `discs.m3u`    | the emulator's disc-control menu                                |
| PCSX2, RPCS3, Cemu              | the first disc | the emulator's own "change disc", with the set in one directory |

In PCSX2, disc 2 is System > Change Disc from the menu bar, or Change Disc in
the quick menu on a controller. The playlist is UTF-8 with LF endings, which is
all Dolphin accepts.

A hand-configured emulator is assumed not to read a playlist unless its
arguments name `{core}`, or RetroArch, Dolphin or DuckStation appears in the
command. `"playlist"` outranks that:

```json
{
  "emulators": [
    {
      "platformSlug": "psx",
      "command": "/usr/bin/mednafen",
      "args": ["{rom}"],
      "playlist": true
    }
  ]
}
```

A set already under `libraryPath` is launched in place, all of it or none, and
only when it sits in one directory; otherwise the whole set lands in the cache,
where the playlist is always written.

#### One disc of a set

RomM's play page has a disc selector, and a native launch honours it: pick a
single disc there and that disc alone is fetched and booted, with no playlist in
front of it, so a four-disc game you are replaying disc one of costs one
transfer instead of four. A picked `.cue` brings the set's tracks with it, since
a sheet cannot boot without them.

Picking "All discs", or launching from anywhere without a disc selector, boots
the whole set as above. So does a pick naming a file this ROM does not answer
to, which a page whose view of the ROM predates a rescan can send: the whole set
still plays the game.

Note that the states of a one-disc boot and a whole-set boot can end up under
different names, since an emulator that names its states after the content it
was handed calls one after the disc and the other after the playlist. The
[savestate](#savestates-synced-with-romm) restore reads the name out of the
directory for exactly this reason.

### Save data

Left to itself an emulator writes save data next to the ROM, where cache
[eviction](#rom-cache) eventually deletes it or RomM scans it out of your
library. So each game gets a directory of its own, keyed on the ROM id, and what
is in there is [synced with RomM](#saves-synced-with-romm) around a launch.

```
<saveDataPath>/<romId>/saves/<name>.srm
<saveDataPath>/<romId>/states/<name>.state
```

The filename comes from the server, so a cached launch and an in-place launch
land on one file. A detected RetroArch is passed `-s` and `-S`, overriding
`savefile_directory` in your `retroarch.cfg`. Set `saveDataPath` to move the
whole tree, a synced folder say. A configured emulator has to be told:

```json
{
  "emulators": [
    {
      "platformSlug": "*",
      "command": "/usr/bin/flatpak",
      "args": [
        "run",
        "org.libretro.RetroArch",
        "-L",
        "{core}",
        "-s",
        "{savefile}",
        "-S",
        "{statefile}",
        "{rom}"
      ]
    }
  ]
}
```

Prefer `{savefile}` and `{statefile}` over `{saves}` and `{states}` where they
are accepted: given only a directory, an emulator names the save after the ROM,
which differs between a cached and an in-place launch when the name needed
rewriting for Windows. Emulators that only read a save directory from their own
config are better left without the tokens.

### Saves synced with RomM

RomM keeps a save library of its own, and a native launch is the one moment this
shell holds a save file RomM also has a copy of. With `syncSaves` on, every
launch asks the server what it has before the emulator starts, offers it each
save the emulator writes while the game runs, and offers whatever is left behind
once it exits.

```
RomM  ──pull──▶  <saveDataPath>/<romId>/saves/<name>.srm  ──push──▶  RomM
```

A push goes into the `autosave` slot, the same one the browser player writes to,
so a game played in either place keeps one save. A slot that has moved on since
this device last saw it is never overwritten: those bytes are filed as an
archival save outside every slot, so the worst a conflict costs is an extra save
to choose between in RomM. Only what changed is sent, except a save RomM does
not hold yet, which goes up regardless.

Only a launch that names the save file syncs one. The built-in RetroArch path
does; a mapping does when its arguments name `{savefile}`. `{saves}` does not
count, since it leaves the emulator to name the save itself -- so add
`{savefile}` to a mapping that has only `{saves}`. To stop syncing altogether,
turn `syncSaves` off; the local files stay where they are.

`deviceId` is what lets the server tell a save this device already has from one
it has never seen. Clear it and the next launch registers a fresh device with no
history, so a save that differs on both sides is archived rather than merged.

A save only reaches the server once it is on disk, and RetroArch writes SRAM
when the content closes. That is one moment to miss, so the built-in RetroArch
launch is handed `autosave_interval` for the run, which makes RetroArch write
the save every `retroarchAutosaveSeconds` while you play. The shell watches that
file, at a third of that interval, and sends each save once two readings of it
agree, the way the browser player uploads on its own tick. Six seconds is the
fastest cadence it asks for, since two readings have to fall in the quiet
between one write and the next. The setting rides
in a small generated config named with `--appendconfig`, one per game, so your
`retroarch.cfg` is untouched; `0` leaves the interval alone. RomM's play page
also passes its full-screen answer per launch, which travels in the same file,
since RetroArch has a flag for starting fullscreen and none for the opposite. A
configured emulator is handed neither: its arguments and its config are yours.

The same config pins where the save goes. `-s` and `-S` name the files, which is
what the shell wants, but they are deprecated and lose to your own settings: a
`savefile_directory`, a sorting option or "save files in content directory"
redirects the write while the read still comes from the named file, so a game
loads the shell's save and writes its own somewhere else, and every launch after
that reports the save as unchanged. So the generated config sets
`savefile_directory` and `savestate_directory` to this game's own directories and
turns every redirect off them off. RetroArch still names the file itself, from
the content, and when that name differs from the one the shell pulled into place
the log says which file the emulator wrote instead.

A launch leaves one save in the slot, not one per interval. The autosave slot is
a history, and every upload into it opens a new version, so the first save a run
sends opens the version and the rest of the run writes over that one, the way a
browser session updates the save it opened. Delete it mid-run, or let the slot
rotate past it, and the next save opens another. The save the launch started
from is never written over: it stays in the slot's history, which is what a
second device's progress is recovered from.

Deleting a save in RomM deletes it here too. The server remembers which slots
were emptied, so a negotiation can tell a save nobody ever uploaded from one its
owner removed, and the next launch drops the local copy instead of offering it
back. A save written after the deletion is new progress and is still sent.

Nothing here can fail a launch.

### When a save does not sync

Every decision a launch makes about saves is logged. A run says what the server
answered and what it is allowed to do, whether it is watching the file and how
often, and the outcome of each transfer: bytes sent to the slot, an archival
save filed, a refusal with the server's reason, or nothing to send with the
file's size and the time it was last written. A save that never arrives is one
of those lines.

What the shell cannot see is the emulator's own reasoning, and "nothing to send,
the save is unchanged" is usually about that: the file the shell handed over
came back untouched, so the emulator wrote its save somewhere else or did not
write one. Set `logEmulatorOutput` to `true` and the emulator's output is
repeated in the shell's log, capped per launch, with the built-in RetroArch
launch asked to be verbose. RetroArch then names the configs it appended and the
save file it resolved, which is what settles where a save went.

### Savestates synced with RomM

With `syncStates` on, the savestates a launch writes are sent to RomM once the
emulator exits, and the ones RomM already holds for the emulator a launch is
about to run are put back into their slots before it starts. So a state saved on
one machine is in the slot menu on the next, and nothing has to be fetched by
hand.

Each slot keeps one entry, named for the game, this machine and the slot.
Playing that slot again replaces it:

```
Chrono Trigger (USA) [study-pc slot 3].state
```

Naming the machine keeps two of them from overwriting each other's slots.
RetroArch's automatic state is `[... auto]`, and its `.bak` copies are skipped.

A state goes up with the picture RetroArch takes as it writes it. RetroArch
takes one only when savestate thumbnails are on, and they are off by default,
so the built-in RetroArch launch asks for them in its generated config whenever
it is syncing that launch's states. It asks only for that launch, and never
asks for them to be turned off. Only that path writes a generated config, so on
a platform answered by a mapping (one you wrote, or a detected standalone
emulator) the picture goes up if you have thumbnails switched on yourself.

Only the slots a run actually wrote are sent, and anything over 128 MiB is
logged rather than sent: a state and the request framing it are both in memory
while it uploads, and the heaviest state a real core writes is far below that.

Syncing needs the states to land where the shell can find them: the built-in
RetroArch path, which pins `savestate_directory`, or a mapping naming
`{states}` or `{statefile}`. Turn `syncStates` off to stop; the local files stay
where they are.

#### Which states come back

A savestate belongs to the core and the build that wrote it, and one loaded into
the wrong core crashes rather than merely disagreeing. So the restore is strict:

- **The emulator has to match.** Only states recorded against the emulator this
  launch runs are offered to it. A state carrying no emulator is nobody's rather
  than everybody's, and stays where it is.
- **The name has to carry a slot.** RomM has no slot of its own, so the
  `[machine slot 3]` name above is the only record of which slot a state is, and
  a slot is the only place an emulator can be asked to load one from. A state
  uploaded from the browser player or by hand names none, and is still yours to
  fetch by hand. So does a backup, deliberately (below).
- **The automatic state stays local.** `[... auto]` names a slot and is left out
  anyway: RetroArch loads it on start without being asked, so another machine's
  copy would replace a session nobody chose to leave.
- **A newer local state wins.** A slot is filled when it is empty, or when
  RomM's copy was written after the file sitting in it.
- **A state this machine pushed is not fetched back.** The upload runs after the
  emulator that wrote the state exits, so RomM's stamp on it is always later
  than the file's. Each push records the row it left in `.pushed-rows.json`
  beside the slots, and a slot whose row is in that record is left alone, while
  a row another machine has written since comes down as before.

Nothing is lost either way round. Before a slot is written over, the state
already in it goes up to RomM, and a slot whose upload does not land is left
exactly as it was. That backup is named apart from the slots:

```
Chrono Trigger (USA) [study-pc slot 3 replaced 2026-09-22 01-16-39-006].state
```

Named that way because a backup filed as this machine's slot 3 would be that
slot's newest state the moment it was written, and the next launch would restore
the bytes this one had just replaced. The marker is what keeps it out of the
restore, and the stamp keeps two displacements of one slot from overwriting each
other. The picture beside a
restored slot is replaced with the one RomM holds, or removed: RetroArch shows
that thumbnail in its own load menu, and a stale one would have you pick a frame
and load something else.

The name a restored state lands under is read out of the state directory rather
than assumed, because the emulator names the state and not the shell. The launch
offers two names of its own -- the one it pins (`-S`, or a mapping's
`{statefile}`) and the one the emulator would derive from the content it was
handed -- and the spelling already on disk decides between them, down to its
case. A name on disk that is neither does not decide, since a
[disc set](#multi-disc-games) launched whole leaves `discs.state1` behind and a
later launch of one disc would restore into a name that launch's emulator never
reads.

Anything that might be that same file is archived first regardless, since two
spellings of one name are one file on Windows and macOS and two on Linux: a
backup of a file that turns out not to be in the way costs a transfer, and the
other way round costs a state.

### Standalone emulator saves

PCSX2, Dolphin, RPCS3 and Cemu keep their saves and states in their own user
folder, beside their settings, under names taken from the game's own id
(`GALE01`, `BLUS30001`) rather than anything the shell hands them. So they are
not given a directory per game the way RetroArch is: a launch pointed at a
folder of its own would also boot an emulator with none of your settings.

Each lets its settings move those folders, and a frontend usually does:
RetroBat rewrites all four into its own `saves` tree before every game it
starts, and EmuDeck moves RPCS3's `dev_hdd0`. The settings stay written, so
the emulator keeps using those folders when the shell starts it too, and the
shell follows them: PCSX2's `MemoryCards` and `SaveStates`, Dolphin's
`GCIFolderAPath` and `NANDRootPath`, Cemu's `mlc_path` and RPCS3's
`/dev_hdd0/` in `vfs.yml`. A value it cannot read, or a relative one the
emulator would resolve somewhere the shell cannot know, leaves the default in
place. The log line below says `moved by its settings` when one was followed.

A configured Dolphin GCI folder is also laid out differently: Dolphin keeps
`<folder>/<region>/` where its default is `GC/<region>/Card A/`. A set always
travels under the default's names, and the card level is added or removed on
this machine, so a save moves between a RetroBat Dolphin and a default one
without landing a level too deep or too shallow.

One consequence of following them: RetroBat keeps one Dolphin for GameCube and
Wii, and points its settings at `saves\gamecube` or `saves\wii` according to
the last game it started. The shell reads whichever is written at launch,
which is the folder Dolphin will use.

What a game's save is, in such a folder, is whatever sits under the name its
own id gives it: a folder for an RPCS3 or Cemu save, a Wii title's storage
tree, a `.gci` per game in a Dolphin card folder. So the unit that syncs is
that whole set rather than a file, and it travels as one zip, through the same
negotiation and the same `autosave` slot a RetroArch save uses. The set comes
down before the emulator starts and goes back up after it exits. RomM's own
streaming stores a save archive the same way, so the two file saves alike.

The game's id and the name its saves go under come from RomM, which reads them
out of the ROM when it scans it, on servers built with that support. **That id
is what makes the set, so a game RomM has no id for syncs nothing.** Such a
launch still says in the log what it found and what the run wrote, which is
what the first version of this did for every launch:

```
[standalone] rom 12: dolphin keeps saves in ~/.local/share/dolphin-emu/Wii/title (default); RomM names 52534245 (folder-exact), which selects 3 of 41 files there
[standalone] rom 12: the run wrote 2 save files: 00010000/52534245/data/save.bin, ...; RomM's target selects 2 of them
```

A line saying RomM's target selects nothing the run wrote is worth reporting.

The rules the set sync keeps, which are not the ones the RetroArch path keeps:

- **A folder that cannot be listed whole syncs nothing.** Part of a set, sent
  to the slot, is what another device would restore over its complete copy.
- **A download replaces the set rather than merging into it**, because a set is
  compared whole: one file left behind that the server's copy does not hold is
  a difference every negotiation afterwards reads as a local change. What it
  displaces goes up as an archival save first, and only files this game's own
  target names are ever written or removed.
- **A slot emptied on the server is not acted on.** Deleting one `.srm` is a
  file; deleting a set is a game's whole save folder, so it is logged and the
  run sends nothing rather than offering the set back.
- **Nothing is sent while the game runs.** A tick would mean re-reading and
  re-hashing the whole set, so the push after the exit is the whole of it.
- **Two games on one emulator at once**: the second leaves the folder alone, as
  before, and syncs nothing that run.

#### Memory cards

PS2 and GameCube saves live on a memory card, and a card holds many games. They
sync per game only where the emulator keeps each game apart on disk:

| Emulator | Syncs per game                                                    | Does not                                     |
| -------- | ----------------------------------------------------------------- | -------------------------------------------- |
| PCSX2    | A folder card, which keeps one folder per save (`BASLUS-20312AC04`) | A file card, PCSX2's default: one 8 MB image |
| Dolphin  | Slot A as a GCI folder, Dolphin's default: one `.gci` per save    | Slot A as a raw memory card image            |

A launch on a card that does not sync says so in the log, with the setting that
changes it. PCSX2 converts a file card to a folder card from its Memory Cards
settings, keeping what is on it. A PS2 save only comes down into a folder card
PCSX2 has already formatted: one that does not exist, is not formatted, or is a
file card is left alone, and what that run writes is filed beside RomM's slot
rather than over it, since it was played on the older save.

#### RomM's memory card library

RomM also keeps whole memory cards, per user and emulator, which is what its
streaming plays PS2 and GameCube games on. With `syncMemoryCards` on (the
default, alongside `syncSaves`), a PS2 or GameCube launch keeps the card it uses
in step with that library, so progress made in a browser session and on this
machine reaches the other:

| Emulator | Card on this machine                                          | Card in the library                       |
| -------- | ------------------------------------------------------------- | ----------------------------------------- |
| PCSX2    | Slot 1's folder card (`Slot1_Filename`, `Mcd001.ps2` default) | `pcsx2`, the folder card's files          |
| Dolphin  | The GCI folder's saves, GameCube only                         | `dolphin`, its `GC/<region>/Card A` saves |

The card used is the one streaming would use, the most recently synced one for
the emulator, created on the first upload when there is none. Before the
emulator starts, the library's newest version is merged into this machine's
card; after it exits, this machine's card is merged into the library's and sent
as a new version. What the server won after exit comes down at the next launch.

A card holds many games, so the merge is per save, against what both sides
last agreed the card held (kept under `<saveDataPath>/.cards/`):

- **A save changed on one side only** takes that side's.
- **A save changed on both** keeps the newer, by when its files were written.
- **A save on one side only** is copied to the other. A deletion is not
  propagated.
- **Nothing is lost.** RomM keeps every version of a card, so a server copy
  that loses is still in its history; a local one that loses is sent as a
  version of its own before it is replaced.

Only a PCSX2 folder card or Dolphin's GCI folder can be merged; a file card or a
raw Dolphin card is left alone and the log says so. Dolphin's GC folder also
holds firmware and card images, which are never sent: only its `.gci` saves are
merged, and the library card's other files are kept as they are.

The per-game saves above still sync alongside, after the card, so other RomM
clients that sync per game see the same progress.

### Standalone emulator savestates

PCSX2's and Dolphin's savestates sync too, with `syncStates` on. They sit in
the same kind of folder as the saves, one the emulator owns, under names built
from the game's id and a slot: `SERIAL (CRC).03.p2s` and `GAMEID.s03`. The
slot conventions are RomM's own (`handler/streaming/states.py`), so a state a
desktop launch mirrors and one pulled off a streamed session are the same kind
of row, and either can restore the other.

What a run writes goes up after it exits; what RomM holds for this emulator
comes back before it starts, into the slots it was written from. A PCSX2 state
carries a picture of the moment of save inside it, which is pulled out and
filed as the state's thumbnail.

Three rules worth knowing:

- **A slot keeps anything newer than RomM's copy**, and the bytes it does give
  up go to RomM first, under a name no later restore will pick.
- **What makes a state this game's is that this run wrote it**, the same way
  the RetroArch mirror decides. A launch plays one game. Where two launches
  shared the emulator's folder, neither can say which states are whose, so the
  run sends none.
- **Every capture is its own row.** There is no stable per-slot name to update
  here, so a slot accrues history, which is what RomM does for a streamed
  session too. The push only sends what the run actually wrote.

RPCS3 writes one exit state per game rather than slots, and Cemu writes none,
so neither syncs states.

The user folder is the emulator's default for your platform, the Flatpak's own
folder for a Flatpak launch, or the install's folder when it is portable
(Dolphin's `portable.txt`, PCSX2's `portable.ini`, Cemu's `portable` folder,
and every RPCS3 on Windows). Anywhere else needs `standaloneDataPaths`:

```json
{
  "standaloneDataPaths": {
    "dolphin": "D:/Emulation/Dolphin/User"
  }
}
```

Inside that folder, a save or state folder the emulator's own settings have
moved is followed, as described under
[Standalone emulator saves](#standalone-emulator-saves).

### RetroArch Cloud Sync

For built-in RetroArch launches, the shell owns asset transfers whenever it is
syncing saves, states or screenshots. Its per-launch config sets
`cloud_sync_enable = "false"` so RetroArch's WebDAV sync cannot independently
pull or push the same files. This applies even when RetroArch normally syncs
to a service other than RomM.

The same config sets `config_save_on_exit = "false"`, so the temporary sync
owner and managed paths are not saved back into your `retroarch.cfg` on exit.
RetroArch's normal Cloud Sync setting still applies when started separately.
Settings changed in RetroArch's menu during a managed run are not automatically
saved on exit either; avoid manually saving its current configuration, which
would include the temporary settings.

The guard is written before the shell pulls any save or state. If it cannot be
written, the shell skips its save, state and screenshot transfers for that run
and logs why; the game still starts with RetroArch's own Cloud Sync settings.
Every relaunch waits for that ROM's previous exit work to finish, including
this fallback, so it cannot race an earlier save or state upload.
Turn off `syncSaves`, `syncStates` and `syncScreenshots` together to leave Cloud
Sync alone on built-in launches. Existing local-directory choices still apply.

Configured emulator mappings keep their own config and arguments. For a custom
RetroArch mapping, choose one transfer owner yourself: disable its Cloud Sync
while using the shell's mirrors, or disable the shell's three sync settings to
use RetroArch Cloud Sync. Do not turn Cloud Sync back on in RetroArch's menu or
in a separate core/game override during a shell-managed run. Live coexistence
testing against a RetroArch install and a WebDAV server remains outstanding.

### Screenshots sent to RomM

With `syncScreenshots` on, the built-in RetroArch launch puts captures into a
fresh directory under `<saveDataPath>/<romId>/screenshots/<runId>`. It pins
`screenshot_directory` and disables content-directory and content-sorting
redirects in the generated config, leaving your own `retroarch.cfg` untouched.
Take screenshots with RetroArch's normal screenshot command.

After exit, PNG and BMP captures are uploaded to RomM's screenshot gallery.
Each upload carries the run id and a hash of the complete capture filename,
with its image extension preserved. Long names stay distinct, and another run
or machine using the same capture filename does not replace it. Savestate thumbnails continue
through the separate state mirror.

Uploads run in the background, with a 30-second timeout per request, and never
hold the next launch. Local captures are kept whether delivery succeeds or
fails. Failed uploads are logged and are not retried automatically. The scan
visits at most 256 directory entries per run and sends only nonempty regular
images up to 20 MiB each; symlinks and subdirectories are ignored.

Set `syncScreenshots` to `false` to leave screenshot settings alone. Configured
emulator mappings and detected standalone emulators keep their own capture
locations and do not upload screenshots through this feature. Live RetroArch
capture and gallery display still need testing against a real server.

### Play sessions reported to RomM

RomM keeps a playtime record per game, and a native launch is invisible to it.
The server can see a ROM being downloaded; it cannot see the forty minutes that
followed. With `trackPlaySessions` on, the shell times the emulator between the
spawn and the exit and posts that to RomM, which is what advances the game's
last-played date, marks it as now playing, and feeds the playtime totals. Time
the machine spent asleep with the emulator open is not counted.

A run shorter than `minPlaySessionSeconds` is not recorded. A launch that fails
once the emulator has started exits in seconds, and recording those would move
the game's last-played date and rewind a finished status back to incomplete for
a game nobody played.

Sessions are queued in `play-sessions.json` beside the config and removed only
once the server has taken them, so a weekend of playing on a train reaches RomM
the next time the shell can see it -- at the next launch that finishes, or when
a window loads. Each session records the server it was played against and is
only ever offered to that one, since a rom id belongs to the server that issued
it: point the shell elsewhere and the old backlog waits rather than being
misfiled.

Each play record carries the account identified before its emulator starts.
Delivery filters by both server and account, so a paired run that exits after
someone else signs in stays queued for its original owner. Revoking that
owner's token does not let the next account adopt its backlog. Records whose
owner could not be identified are retained but never sent automatically.
Legacy rows without an explicit launch owner are also left unsent, because
a server-wide queue owner cannot prove which account played a given session. The normal age and size
bounds still apply.

Like save sync, none of this can fail a launch, and it reports as the same
`deviceId` the saves sync under. A machine that could not register one sends
nothing and waits, rather than filing playtime against no machine at all.
Turning `trackPlaySessions` off stops sessions being recorded; anything already
queued is still sent.

### Firmware from RomM

RomM has a firmware library of its own: BIOS files uploaded per platform, served
from `/api/firmware`. These are fetched the way a ROM is, skipped when disk
already matches the size the server reports, into one directory per platform:

```
<biosPath>/<platformSlug>/<file name>
```

Per platform rather than per game, because the emulator is what has to find them
under the name it expects. The directory is kept as a mirror, so firmware
deleted in RomM goes from here on the next launch -- but only in response to a
list actually received, and nothing about it can fail a launch. Set
`useRommFirmware` to `false` to switch it off, or `biosPath` to move it.

A detected RetroArch gets the mirror in its own system directory. The shell
reads `system_directory` from the `retroarch.cfg` that RetroArch uses (the one
beside a portable or frontend-bundled copy on Windows, otherwise your profile's)
and copies in each mirrored file you do not already have there. Your own files
stay visible to the launch, which matters most with a frontend, whose `bios`
folder is where everything already lives, and a file you have is never
replaced. When the config names no directory this can use (none, `default`, or
one that does not exist), RetroArch is pointed at the mirror instead, with a
generated config naming `system_directory` passed as `--appendconfig`, layered
over your own settings rather than editing your `retroarch.cfg`. That launch
sees only RomM's files for the platform.

A hand-configured RetroArch needs `{biosconfig}`, which always points at the
mirror; any other emulator takes `{bios}`, that platform's directory:

```json
{
  "emulators": [
    {
      "platformSlug": "*",
      "command": "/usr/bin/flatpak",
      "args": [
        "run",
        "org.libretro.RetroArch",
        "--appendconfig={biosconfig}",
        "-L",
        "{core}",
        "{rom}"
      ]
    },
    {
      "platformSlug": "psx",
      "command": "/usr/bin/duckstation-qt",
      "args": ["-bios-path", "{bios}", "-batch", "{rom}"]
    }
  ]
}
```

`{biosconfig}` is safe on every platform, including the many with no firmware;
remove it if you set `useRommFirmware` to `false`.

PCSX2, Dolphin, RPCS3 and Cemu take no BIOS directory on the command line, so
before each launch the shell puts the mirror where the emulator already looks.
Files are only copied into a user folder the emulator has already created, and
RPCS3 runs its own installer. A file you already have is never replaced, and no
emulator setting is changed:

| Emulator | What is placed                                                                                                               |
| -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| PCSX2    | Every mirrored file, into its BIOS folder (the `[Folders] Bios` path in `PCSX2.ini` when set)                                |
| Dolphin  | `dsp_rom.bin` and `dsp_coef.bin` (at their exact sizes) into `GC/`; a retail IPL dump, recognised by its checksum, as `GC/<region>/IPL.bin` |
| RPCS3    | A `.pup` (preferably `PS3UPDAT.PUP`), installed with `rpcs3 --headless --installfw` when its `dev_flash` has no firmware    |
| Cemu     | Keys from `keys.txt` that its own `keys.txt` lacks, appended under a comment; `otp.bin` and `seeprom.bin` when missing        |

The mirror is flat, while a few cores want a subdirectory (Flycast looks for
`dc/dc_boot.bin`) -- put those outside `<biosPath>`.

### Queued device installs

With `acceptRemoteInstalls` on, the paired desktop advertises remote-install
support. Queue a game to this device from RomM's web UI and leave the app
running. The worker polls the claim endpoint every 15 seconds; claims refresh
online presence, so no socket connection is needed. Connection failures back
off up to 60 seconds. Install requests belong to the paired account even if
the browsing window is signed into someone else.

The worker downloads the request's exact file ids, checks every byte count,
and publishes the complete game only when the request is still live. It keeps
a completion manifest, which lets it report `already_installed` after a
restart or a lost acknowledgement instead of downloading the game again.
Interrupted staging trees are removed on the next startup. An existing
installation with different contents is preserved and the new request fails;
remove its local directory before requesting a replacement.

Taskbar progress and logs show bytes transferred. Foreground page downloads
keep priority over background progress. RomM's current API accepts terminal
outcomes (`done`, `already_installed`, `failed`), not byte-level progress, so
the web UI shows the taken request until its outcome arrives. Cancellation
and credential/config changes are checked during transfers about every two
seconds. Uncertain contact pauses the transfer without reporting false
success; a later claim retries it. A transfer with no incoming bytes for two
minutes fails. Partial transfers restart from the beginning.

Installed data lives under:

```
<cachePath>/.installed/<server-and-account hash>/<romId>/
```

The manifest pins that directory against eviction. Native play validates it
against current ROM file ids, sizes and available hash/mtime revisions and reuses its files through the existing single,
disc-set and folder-game launch paths. Installed games are kept separately
from temporary launch downloads, so `cacheLimitBytes` does not reclaim their
space. To uninstall, remove the whole ROM directory while that game is not
running. Removing a request in RomM does not uninstall completed local data.
A cancellation arriving after publication may leave a completed installation.

Set `acceptRemoteInstalls` to `false` to stop claiming and clear the advertised
capability. Quitting the app aborts active install work; it does not install
emulators or start downloaded games. On macOS, installs can continue with the
window closed while the app remains running. The worker accepts at most 500
claims and 10,000 files per ROM metadata response and rejects unsafe or
ambiguous paths. It uses the same scopes requested during device pairing.

To exercise downloads, cancellation, restart recovery and cache reuse against
local fixtures, build and run `npx electron scripts/check-installs.cjs`.
Real-server queuing and platform taskbar behavior still need verification.

### ROM cache

Downloaded ROMs are cached under `cachePath`, one directory per ROM:

```
<cachePath>/<romId>/<name>
```

The directory carries the ROM id, so the file keeps the name the server gave it
and an emulator deriving anything from that name agrees with a launch straight
out of the library. Once the cache exceeds `cacheLimitBytes` (20 GB by default),
least-recently-used ROMs are evicted a whole directory at a time.

## Security model

The window loads a remote origin and renders artwork pulled from third-party
metadata providers, so the renderer is treated as untrusted:

- `contextIsolation`, `sandbox` and `nodeIntegration: false` are all enforced,
  and self-signed certificates prompt once, then are remembered by fingerprint.
- Navigation stays on your server's origin, redirects included; every other link
  goes to your real browser. The exception is the OIDC endpoint, which opens the
  auth window described under [Signing in](#signing-in) -- carrying no preload,
  so `window.rommNative` is reachable only from your server's page.
- The camera is granted only to your server's origin, only to the top-level
  frame and only for video, so RomM's barcode scanner works while embedded
  metadata cannot reach it. Every other permission is refused.
- The renderer never supplies an executable or arguments. It names a game and
  the cores its platform supports; the command comes from your config, and
  processes are spawned with an argument array, never a shell string.
- Core names are matched against `[a-z0-9_]+` before becoming a path or a
  buildbot request, and a downloaded core is written only to the cores directory
  after its checksum is verified.
- An installer or emulator build is downloaded only after you say yes, only to a
  fixed directory, and only from origins pinned per project. The shell never
  runs it, and a short transfer is deleted rather than opened.
- ROM and firmware URLs must resolve to the configured server origin and an
  `/api/` route. A firmware filename is used verbatim, because that is the name
  an emulator looks for, so one that is not already a plain filename is refused
  rather than rewritten.

## Packaging

```bash
npm run package            # for this machine
npm run package -- --linux # or --win, --mac
```

Output lands in `release/`. Tagging `v*` runs the same build on all three
platforms and opens a draft GitHub release; a manual workflow run builds the
artifacts without releasing them.

| Platform | Format   | Unsigned experience                                   |
| -------- | -------- | ----------------------------------------------------- |
| Linux    | AppImage | Normal, nothing is signed on Linux anyway             |
| Windows  | zip      | SmartScreen warns until the binary earns reputation   |
| macOS    | zip      | Gatekeeper blocks; approve under Privacy and Security |

Nothing is signed yet, and auto-update is not wired up.
`electron-builder.yml` carries the signing and notarization options as commented
configuration, so enabling them is a credentials change rather than a code one.
macOS auto-update needs a Developer ID, so signing and updates land together.

Linux ships an AppImage rather than a Flatpak deliberately: a Flatpak cannot
casually launch the emulators installed on the host, which is the one thing this
shell exists to do.

## Layout

```
src/
  main/             Main process
    config.ts       Persisted settings and RetroArch autodetection
    emulator/       Which emulator and core a platform gets, and fetching
                    either one: RetroArch's installer, libretro cores from
                    the buildbot, and the standalone PCSX2, Dolphin, RPCS3
                    and Cemu -- detected, or offered from each project's
                    own release index
    launcher.ts     Download, resolve, spawn, track
    rom-cache.ts    Download with the window's session cookies
    cache/          LRU eviction over the ROM cache
    auth/           Telling a session that has expired from a scope that was
                    never granted, and getting back to a login page
    saves/          Per-game save and state directories
    discs/          Multi-disc sets: disc selection and the .m3u that boots
                    them
    firmware/       Mirroring RomM's own BIOS library, per platform
    play/           Timing a launch and reporting it to RomM's play sessions,
                    queued on disk until the server takes it
    safety.ts       Validation of everything the renderer sends
    window.ts       Window creation and navigation policy
    index.ts        App lifecycle, single-instance lock, initial window
    ipc.ts          IPC handlers behind window.rommNative
    argv.ts         Command-line flag parsing
    download.ts     Fetching a file the OS is then asked to open
    zip.ts          Minimal reader for the buildbot's core archives
    spike.ts        TEMPORARY: the --spike harness (see above)
  preload/          contextBridge surface (window.rommNative)
  shared/           Types shared with the RomM frontend
```

## License

AGPL-3.0-only, matching RomM.
