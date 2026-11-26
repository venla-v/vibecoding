#!/usr/bin/env bash
# Non-root fallback for containers without Chromium's system libraries (no sudo needed):
# downloads the Ubuntu .deb packages with `apt-get download`, unpacks them into e2e/.deps/root
# and writes e2e/.deps/fonts.conf. playwright.config.ts picks these up automatically.
# Where you have root, prefer: npx playwright install --with-deps chromium
set -euo pipefail
DEPS="$(cd "$(dirname "$0")/.." && pwd)/.deps"
mkdir -p "$DEPS/debs" "$DEPS/root"
cd "$DEPS/debs"
apt-get download \
  libnspr4 libnss3 libatk1.0-0t64 libatk-bridge2.0-0t64 libdbus-1-3 libcups2t64 libxcb1 libxkbcommon0 \
  libasound2t64 libgbm1 libx11-6 libxext6 libcairo2 libpango-1.0-0 libxcomposite1 libxdamage1 libxfixes3 \
  libxrandr2 libatspi2.0-0t64 libavahi-common3 libavahi-client3 libxau6 libxdmcp6 libdrm2 libpng16-16t64 \
  libfontconfig1 libfreetype6 libxrender1 libxcb-render0 libxcb-shm0 libpixman-1-0 libfribidi0 libthai0 \
  libharfbuzz0b libxi6 libxres1 fontconfig-config fonts-dejavu-core libdatrie1 libgraphite2-3 libbsd0 \
  libmd0 libbrotli1 libwayland-server0 libexpat1
for f in *.deb; do dpkg -x "$f" "$DEPS/root"; done
cat > "$DEPS/fonts.conf" <<XML
<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig><dir>$DEPS/root/usr/share/fonts</dir><cachedir>$DEPS/fc-cache</cachedir></fontconfig>
XML
echo "Local libs ready in $DEPS/root"
