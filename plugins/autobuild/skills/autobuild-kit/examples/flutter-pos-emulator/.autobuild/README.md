# Autobuild kit: Example POS (Flutter, Android)

> **Example.** This shows a filled-in kit for a Flutter Android app that is
> verified on an emulator on the host, against the API kit's local stack. It
> uses no Docker: an Android emulator needs hardware virtualisation that Docker
> Desktop on Windows cannot give a container. App ids, paths and screen text are
> illustrative: check every one against the real repo before copying.

Everything an unattended agent needs to build, install, reset, drive and
verify the POS on its own.

## What this repo provides

The point-of-sale app staff use on the counter tablet.

| Thing | URL or address | Notes |
|---|---|---|
| POS app | package `nz.example.pos.next` on `emulator-5560` | The kit's own emulator, on a fixed port so it never touches another device |

## What it needs

| Need | Provided by | Notes |
|---|---|---|
| The API | the API repo's kit: run its `up.ps1` first | `API_URL`, default `http://localhost:5080`. The app reaches it as `http://10.0.2.2:5080` from inside the emulator |
| Android emulator | Android SDK on the host, AVD `autobuild_pos_tablet` | Tablet, API 34, Google APIs x86_64. Create once: see "Local files" |
| Flutter | `fvm` with the version pinned in `.fvmrc` | The kit uses `fvm flutter` if fvm is installed |
| Card terminal | not available: payment screens run against the API kit's payment mock | Card-present items are `passed-mock` |

Start order: API kit `up.ps1`, then this kit's `up.ps1`.

## Commands

`pwsh -File .autobuild/<command>.ps1`. Each exits 0 on success or non-zero with
a one-line reason. Each is safe to run twice.

| Command | Does |
|---|---|
| `up.ps1` | Checks the API answers, starts the emulator if needed, builds a debug APK pointed at the API, installs and launches it. |
| `down.ps1` | Stops the app, and the emulator if this kit started it. |
| `reset.ps1` | Clears this app's data on the emulator. The API's data is reset by the API kit's `reset.ps1`. |
| `health.ps1` | API answers, emulator booted, app process running. |
| `selftest.ps1` | reset, up, health, then signs in as the seeded staff login and checks the home screen shows the seeded venue, with screenshots. |

`up.ps1 -SkipBuild` reinstalls the last APK without building, for a reviewer
checking a build that is already made.

## Test data and logins

This kit creates no data. It uses the API kit's seeded logins:

| Login | Used for |
|---|---|
| autobuild.staff@example.test | Normal staff flows |
| autobuild.manager@example.test | Manager-only screens (refunds, settings) |

## Running two at once

Not supported: one emulator, one app install. Agents that need the app take
turns.

## Local files and secrets

`local-files.txt`:

- `apps/pos/.env.test`: the app's test environment bundle. It is git-ignored,
  so a new worktree does not have it. Generate it with `tool/gen-env test` (or
  copy it from the main checkout). An earlier run lost most of its test
  coverage because this was missing from its worktrees.
- The AVD is machine setup rather than a file. Create it once:
  `avdmanager create avd -n autobuild_pos_tablet -k "system-images;android-34;google_apis;x86_64" -d pixel_tablet`

## Off limits

- Any other app on the emulator or on a connected device, and above all the
  shipping POS package. Every `adb` command names `-s emulator-5560` (or the
  serial in `AUTOBUILD_ANDROID_SERIAL`) and this kit's package.
- `adb reboot`, `root`, `remount`, wiping or factory-resetting any device.
- A physical till, unless a job names its serial in `AUTOBUILD_ANDROID_SERIAL`.

## Known gaps

- No real card terminal: card-present payment items pass against a mock only.
- Printing goes nowhere on the emulator; receipt items are checked by the
  print job the app logs, not by paper.
