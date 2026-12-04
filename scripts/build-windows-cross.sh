#!/usr/bin/env bash
# Build the portable Windows app on Linux, into dist-app/ and
# dist-app/cumohled-windows-x64.zip. For trying a build on a Windows PC;
# releases are built on Windows (scripts/build-app.ps1, release.yml).
#
# Needs: cargo-xwin, the x86_64-pc-windows-msvc target, clang, lld, 7z, curl.
#
# Like any local build, it takes in what is in the project: the TMDB key from
# .env.local and the universe logos from logos/. A ZIP made from such a tree
# carries both, so it is not for handing out.
set -euo pipefail

TARGET=x86_64-pc-windows-msvc
# The same pins as release.yml (libmpv) and build-mpv-wrapper.sh (wrapper).
MPV_TAG=2026-11-22-09cf7a11f2
MPV_ASSET=mpv-dev-lgpl-x86_64-20261122-git-09cf7a11f2.7z
MPV_SHA256=63984c1d1b082ae7f5215a99825d7dbeab420328f66365c21e607892f786c17d
WRAPPER_REPO=https://github.com/nini22P/libmpv-wrapper.git
WRAPPER_COMMIT=7b986564c051c6188ed187787481f6bc99ae8b5a # v0.1.1

root="$(cd "$(dirname "$0")/.." && pwd)"
lib="$root/src-tauri/lib"
out="$root/dist-app"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$lib"

if [ ! -f "$lib/libmpv-2.dll" ]; then
  mkdir "$work/dl" "$work/x"
  curl -sSfL -o "$work/dl/$MPV_ASSET" \
    "https://github.com/zhongfly/mpv-winbuild/releases/download/$MPV_TAG/$MPV_ASSET"
  echo "$MPV_SHA256  $work/dl/$MPV_ASSET" | sha256sum -c
  7z e "$work/dl/$MPV_ASSET" -o"$work/x" libmpv-2.dll -r -y >/dev/null
  cp "$work/x/libmpv-2.dll" "$lib/libmpv-2.dll"
fi

# From source, with the C runtime built in; see build-mpv-wrapper.sh.
if [ ! -f "$lib/libmpv-wrapper.dll" ]; then
  git clone --quiet "$WRAPPER_REPO" "$work/wrapper"
  git -C "$work/wrapper" -c advice.detachedHead=false checkout --quiet "$WRAPPER_COMMIT"
  # Without the default feature, which only writes a C header: it runs the
  # compiler for this machine with the Windows flags, and stops there.
  RUSTFLAGS="-C target-feature=+crt-static" \
    cargo xwin build --release --no-default-features --target "$TARGET" --manifest-path "$work/wrapper/Cargo.toml"
  cp "$work/wrapper/target/$TARGET/release/mpv_wrapper.dll" "$lib/libmpv-wrapper.dll"
fi

cd "$root"
npm run tauri build -- --runner cargo-xwin --target "$TARGET" --no-bundle

# A new folder each time, so nothing from an older build ends up in the ZIP.
stage="$work/cumohled"
mkdir "$stage"
cp "src-tauri/target/$TARGET/release/cumohled.exe" "$stage/"
cp "$lib/libmpv-2.dll" "$lib/libmpv-wrapper.dll" "$stage/"
cp LICENSE NOTICE.md LICENSE.LGPL-2.1.txt "$stage/"
mkdir -p "$out"
rm -f "$out/cumohled-windows-x64.zip"
(cd "$work" && 7z a -tzip "$out/cumohled-windows-x64.zip" cumohled >/dev/null)
cp "$stage"/* "$out/"
echo "Built $out/cumohled-windows-x64.zip"
