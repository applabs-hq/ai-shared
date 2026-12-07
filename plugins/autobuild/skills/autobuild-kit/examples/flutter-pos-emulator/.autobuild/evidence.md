# Evidence in the Example POS

Save to the job's `evidence/<item-id>/`. Set `AUTOBUILD_EVIDENCE_DIR` to that
folder and `selftest.ps1` writes there too. Every `adb` command names the
device: `adb -s $Serial ...`. `$Serial` is `emulator-5560` unless
`AUTOBUILD_PORT_OFFSET` or `AUTOBUILD_ANDROID_SERIAL` moves it; dot-source
`lib.ps1` and `config.ps1` to get it.

| Kind of item | Capture | How |
|---|---|---|
| A screen or state | Screenshot, named after the design it is compared to | `Save-Screenshot` in `config.ps1`, or `adb -s $Serial exec-out screencap -p > 04-refund-dialog.png` (from `cmd`, so the bytes are not mangled) |
| Text on screen | UI dump | `adb -s $Serial shell uiautomator dump /sdcard/ui.xml` then `adb -s $Serial exec-out cat /sdcard/ui.xml` |
| A flow with movement | Screen recording, under 3 minutes | `adb -s $Serial shell screenrecord /sdcard/flow.mp4`, then `adb -s $Serial pull /sdcard/flow.mp4` |
| What the app did | Its log lines only | `adb -s $Serial logcat -d --pid=<pid of the app>` |
| What reached the API | The API kit's evidence (request log, database query) | See the API kit's `evidence.md` |

For a UI item, put the screenshot next to the design it should match and list
every difference you see, however small, in `notes.md`. The lead decides which
matter.

## Things that look like proof but aren't

- A widget test or golden test passing is not evidence for a behaviour item.
  Use the app on the emulator.
- A screenshot taken before the screen finished loading. Wait for a label that
  only appears when it has (`Find-UiNode`).
- Anything from a device other than the kit's emulator, unless the job named it.
