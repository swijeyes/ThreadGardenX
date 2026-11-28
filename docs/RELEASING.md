# Releasing

Build output goes to `./release` (git-ignored):

| File | What it is |
|---|---|
| `ThreadGardenX-<v>-mac-arm64.dmg` | macOS 12+ on Apple Silicon |
| `ThreadGardenX-<v>-mac-x64.dmg` | macOS 12+ on Intel |
| `ThreadGardenX-<v>-win-x64-portable.exe` | Windows 10 (1809+) / 11, x64, single EXE, no installer |
| `ThreadGardenX-<v>-linux-x86_64.AppImage` | Linux x86_64 with WebKitGTK 4.1 |
| `SHA256SUMS.txt` | SHA-256 of every file above |

The version comes from `src-tauri/tauri.conf.json` (keep `package.json` and
`src-tauri/Cargo.toml` in step).

## Building locally

Prerequisites: Node 22+, Rust (pinned by `rust-toolchain.toml`), and the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS.

```bash
npm ci
npm run package        # picks the right one for this OS
```

- **macOS** (`npm run package:mac`): builds both DMGs. Needs Xcode command line
  tools and `rustup target add aarch64-apple-darwin x86_64-apple-darwin`.
  A DMG can only be built on macOS.
- **Windows** (`npm run package:win`): builds the portable EXE with
  `tauri build --no-bundle`. Best built on Windows or in CI.
  - From macOS/Linux you can cross-compile with
    `npm run package:win:cross` (needs `cargo install cargo-xwin`, LLVM's
    `lld-link`/`clang`, and `rustup target add x86_64-pc-windows-msvc`).
    This is how the local 1.0.0 EXE was produced; test it on real Windows.
- **Linux** (`npm run package:linux`): builds the AppImage. Build on Linux
  (Ubuntu 22.04 recommended for older glibc) or in CI.

Each script builds through `scripts/tauri-release.mjs`, which applies
`src-tauri/tauri.release.conf.json` (drops the dev URL and dev CSP), remaps
source paths so binaries don't contain build-machine paths, and makes sure
symbol stripping works. Each script then runs `scripts/collect-release.mjs`, which copies outputs
into `./release` with the names above, fails if one is missing, and rewrites
`SHA256SUMS.txt`. Verify with `shasum -a 256 -c SHA256SUMS.txt` (macOS) or
`sha256sum -c SHA256SUMS.txt` (Linux).

## CI

`.github/workflows/release.yml` builds all three OSes on every PR and on
`v*` tags; on a tag it attaches everything to a **draft** GitHub Release with a
combined `SHA256SUMS.txt`. Actions are pinned to commit SHAs, permissions are
read-only except the publish job, and no secrets are needed for unsigned builds.

## Runtime requirements

- **Windows**: needs the WebView2 runtime (built into Windows 11 and present
  on current Windows 10). The VC++ runtime is linked statically (Tauri's
  hybrid CRT: static vcruntime + the Universal CRT that ships with Windows
  10/11), so no redistributable is required.
- **Linux**: needs WebKitGTK 4.1 and FUSE for AppImages (`libfuse2` on
  Ubuntu 22.04+, or run with `--appimage-extract-and-run`).

## Unsigned-app warnings

The builds are not code-signed.

- **macOS Gatekeeper**: "ThreadGardenX can't be opened because Apple cannot
  check it…". Right-click the app > **Open** > **Open** (once). On recent
  macOS you may need System Settings > Privacy & Security > **Open Anyway**.
- **Windows SmartScreen**: "Windows protected your PC". Click **More info** >
  **Run anyway**.
- **AppImage**: `chmod +x ThreadGardenX-*.AppImage`, then run it. Some distros
  need FUSE (`sudo apt install libfuse2`) or WebKitGTK 4.1.

Always publish `SHA256SUMS.txt` so users can verify downloads.

## Optional: signing later

- **Apple Developer ID + notarization**: set `bundle.macOS.signingIdentity`
  and provide `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_ID`,
  `APPLE_PASSWORD` (app-specific), `APPLE_TEAM_ID` as CI secrets; Tauri signs
  with the hardened runtime and the (empty) `src-tauri/entitlements.plist`
  and notarizes during `tauri build`.
- **Windows code signing**: set `bundle.windows.certificateThumbprint` (or a
  `signCommand` for cloud HSM / Azure Trusted Signing) and sign the EXE
  after `tauri build --no-bundle` with `signtool sign /fd sha256 /tr <tsa> /td sha256`.
