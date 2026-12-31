# Orion

Local AI, hotspot streaming, nearby chat and endless Tetris. Tauri 2 (Rust + web UI), llama.cpp for models.

All commands below run **on your laptop**, in this folder.

## Linux (Ubuntu/Debian)

Install the built package:

    sudo apt install ./Orion_0.1.0_amd64.deb

Built on Ubuntu 24.04, so it needs that or newer (or Debian 13).

Or build it yourself:

    sudo apt install build-essential cmake clang libclang-dev libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libssl-dev libayatana-appindicator3-dev libdbus-1-dev
    cargo test -p orion-core
    npx @tauri-apps/cli@2 build -b deb

## Windows and macOS

Install Rust, CMake and LLVM/clang (macOS: Xcode command line tools), then:

    npx @tauri-apps/cli@2 build

Or push this folder to a GitHub repository and run the **build** workflow (Actions tab). It produces
desktop installers and an Android debug APK. **The workflow has not been run yet**, so expect to fix a step or two.

## Android

Use the workflow above, or with Android Studio and the NDK installed:

    npm install --save-dev @tauri-apps/cli@2
    npx tauri android init
    python3 scripts/android_permissions.py
    LLAMA_LIB_PROFILE=Release npx tauri android build --debug --apk --target aarch64

## iOS

Needs a Mac, Xcode and an Apple developer account for signing:

    npx @tauri-apps/cli@2 ios init
    npx @tauri-apps/cli@2 ios build

Copy the four usage descriptions from `src-tauri/Info.plist` into the generated iOS `Info.plist`.

## Terminal control

Grant access in the app, then use the `orion-cli` file (`chmod +x orion-cli`, then `./orion-cli help`),
or from source:

    cargo run -p orion-core --bin orion-cli -- help
    cargo run -p orion-core --bin orion-cli -- ask "what is an op-amp"

## Using two devices

1. Device A turns on its hotspot; device B joins it.
2. On A: Stream → Host a stream (or Chat → Be visible). Note the address and six-digit code.
3. On B: enter them under Watch a host, Chat or Remote.

## Account

Register on first launch, then sign in each time the app starts. One account per device; only an Argon2 hash
is stored, in `accounts.json`. It locks the app but does not encrypt the folder. There is no password recovery:
delete `accounts.json` to register again (on Android, clear the app's data, which also removes models).

## Device ID and people

Each account gets a random key (`identity.key`); the ID shown is a fingerprint of it, not a hardware ID. You accept a
person once, after comparing IDs, and are warned if a different ID uses an accepted name. Chat, files and AI
questions are signed; they are not encrypted.

## The Orion folder

`~/Orion` on computers; app-private storage on Android; the app's Documents on iOS.
Subfolders: models, chat, received, music, backgrounds, captures. Settings are in `settings.json`.

## Limits

- Bluetooth: Linux, Windows, macOS and Android; not yet tested on real radios. No iPhone support.
- Models are text-only: the camera shows and streams, but the AI cannot see it.
- Speech input depends on the system web view and is often missing. There is no offline recogniser.
- Voice reply on Linux needs `speech-dispatcher`; on Android it may be unavailable.
- Hotspot traffic is not encrypted by the app; it relies on the hotspot's WPA2 password.
- The folder restriction is enforced by the app, not by an operating-system sandbox.
- Android has no background service, so 24/7 access lasts only while the app is alive.
- The bundled track is for your own use. Replace `ui/bgm.mp3` before sharing the app publicly.
- PC builds need an AVX2 CPU (see `.cargo/config.toml`).

## Connecting two devices

1. On both devices open Chat and turn **Visible** on.
2. Tap **Find people**, pick the name and ID, tap **Connect**.
3. The other device taps **Accept**.

Text goes over Bluetooth. For images and files, turn on a hotspot on one device
and join it from the other. Messages are signed, not encrypted.
