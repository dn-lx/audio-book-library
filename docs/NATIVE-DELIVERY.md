# Native delivery

The Expo project in apps/mobile targets iOS and Android. Use Node 24, npm ci and npm run prepare:assets before development. Run npm run dev:mobile and open on a compatible Expo development build/device. The WebView, native audio and file picker use native modules.

## Private assets

After preparing the web book, run node scripts/bundle-mobile-book.mjs. This copies the complete book into ignored native asset directories and emits a static require catalog. Never commit that catalog or the full book into the public source repository. A clean checkout starts empty and supports importing PDF/audio from Files.

## Build

`npm run build:mobile` exports both platform JavaScript bundles and assets. It verifies Metro resolution and Hermes packaging; it does not create signed installation files or prove native device behavior.

EAS configuration is supplied in apps/mobile/eas.json. From apps/mobile, connect the owner's Expo account/project and run `eas build --profile preview --platform android` for a preview APK, or a development/production iOS build with the owner's Apple signing account. Configure the real EAS project identity before publishing updates or stores. No signing keys, account credentials, EAS project or store submission is created by this initial implementation.

## Device acceptance before store release

Read/listen through chapter changes; switch rapidly between chapters; restore progress and manual PDF pages; import/remove local files; verify PDF rendering on supported iOS/Android versions; check interruptions, silent mode, headphones, lock-screen controls and background playback. VoiceOver/TalkBack and real-device typography/layout need verification. The current native sleep timer requires the app to remain open; no exact background alarm is promised.

Android/iOS exports have been generated locally. No emulator, signed APK/IPA, physical-device run or store review is represented as complete.

Before native signing or OTA release, resolve/review REQ-005 and docs/SECURITY-REVIEW.md. No signing or OTA behavior is certified by this initial export.

## Expo SDK 58.1 upgrade evidence (2026-12-04)

`apps/mobile` is on expo 58.1.1 and react-native 0.88.1; `expo install --check` is satisfied and both production audits exit 0 at high severity (three moderate minimatch nodes remain, see docs/SECURITY-REVIEW.md). Locally on Windows: typecheck, web build, budget and Android/iOS JavaScript export pass; 106 of 109 unit tests pass (3 need symlink privilege or Python `fcntl`); 79 of 80 browser tests passed in the full `CI=1` run. The failure, `expiry signs out an open reader…` in `tests/e2e/accounts.spec.ts`, is a timing race on its 1.6 s session expiry: repeated five times per viewport it failed 7 of 10 after the upgrade and 5 of 10 on the previous commit `eb3dbe5`; Fixed afterwards in the test only: the session now expires after five minutes and Playwright moves the page clock past it. It then passed 30 of 30 repeats and the full `CI=1` run (80 of 80), and failed as expected against a temporary build with the expiry sign-out removed. `expo-doctor` rejects the legacy `splash` field in `app.json`, as it did before the upgrade.

Not verified (no device, emulator or Android SDK was used): native compile and install on Android and iOS, a new development build, audio playback with background/lock-screen controls and interruptions, PDF WebView rendering, file import and removal, secure-store sign-in persistence across an app update, safe-area layout, haptics, and VoiceOver/TalkBack.
