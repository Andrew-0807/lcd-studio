#!/bin/sh
# Cross-build the Windows installer from Linux. Needs: clang, lld, llvm, makensis, cargo-xwin, tauri-cli 2,
# and `rustup target add x86_64-pc-windows-msvc`.
set -e
cd "$(dirname "$0")"
cargo tauri build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis
