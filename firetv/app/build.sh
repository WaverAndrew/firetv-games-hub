#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
tools="/srv/apps/tv-agent/research/tools"
export JAVA_HOME="$tools/root/usr/lib/jvm/java-21-openjdk-arm64"
export LD_LIBRARY_PATH="$tools/root/usr/lib/aarch64-linux-gnu/android:$tools/root/usr/lib/aarch64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"

mkdir -p build/classes build/dex res/drawable-xhdpi

# Generate sleek dark glass Leanback banner (320x180) and launcher icon (192x192)
python3 - <<'PY'
import math, struct, zlib, pathlib

def write_png(path, w, h, pixels):
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        raw.extend(pixels[y*w*4:(y+1)*w*4])
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(bytes(raw), 6)) + chunk(b'IEND', b'')
    pathlib.Path(path).write_bytes(png)

def blend(buf, w, h, x, y, r, g, b, a):
    if x < 0 or y < 0 or x >= w or y >= h or a <= 0: return
    idx = (y * w + x) * 4
    inv = 1.0 - a
    buf[idx] = int(min(255, buf[idx] * inv + r * a))
    buf[idx+1] = int(min(255, buf[idx+1] * inv + g * a))
    buf[idx+2] = int(min(255, buf[idx+2] * inv + b * a))
    buf[idx+3] = 255

def fill_round_rect(buf, w, h, x0, y0, rw, rh, rad, col):
    r, g, b, a = col
    for y in range(max(0, int(y0)), min(h, int(y0 + rh))):
        for x in range(max(0, int(x0)), min(w, int(x0 + rw))):
            dx = max(x0 + rad - x, 0, x - (x0 + rw - rad - 1))
            dy = max(y0 + rad - y, 0, y - (y0 + rh - rad - 1))
            if dx*dx + dy*dy <= rad*rad:
                blend(buf, w, h, x, y, r, g, b, a)

def fill_circle(buf, w, h, cx, cy, rad, col, glow=0):
    r, g, b, a = col
    span = int(rad + glow + 2)
    for y in range(max(0, int(cy - span)), min(h, int(cy + span + 1))):
        for x in range(max(0, int(cx - span)), min(w, int(cx + span + 1))):
            d = math.hypot(x - cx, y - cy)
            if d <= rad:
                blend(buf, w, h, x, y, r, g, b, a)
            elif glow > 0 and d <= rad + glow:
                f = (1.0 - (d - rad) / glow) ** 2
                blend(buf, w, h, x, y, r, g, b, a * f * 0.45)

def make_art(w, h, out_path):
    buf = bytearray(w * h * 4)
    for y in range(h):
        for x in range(w):
            # Obsidian background with subtle dual neon glow
            d1 = math.hypot(x - w*0.25, y - h*0.5) / (w * 0.7)
            d2 = math.hypot(x - w*0.75, y - h*0.5) / (w * 0.7)
            g1 = max(0.0, 1.0 - d1) ** 2
            g2 = max(0.0, 1.0 - d2) ** 2
            idx = (y * w + x) * 4
            buf[idx]   = int(min(255, 8 + g2 * 48 + g1 * 8))
            buf[idx+1] = int(min(255, 11 + g1 * 56 + g2 * 10))
            buf[idx+2] = int(min(255, 18 + g1 * 44 + g2 * 34))
            buf[idx+3] = 255
    # Center dashed net
    cx = w // 2
    for y in range(int(h*0.14), int(h*0.86), 14):
        fill_round_rect(buf, w, h, cx - 1, y, 3, 7, 1, (255, 255, 255, 0.22))
    # Left cyan paddle
    pw = max(10, int(w * 0.042))
    ph = int(h * 0.42)
    fill_round_rect(buf, w, h, int(w*0.15), int(h*0.22), pw, ph, pw//2, (56, 242, 184, 1.0))
    # Right magenta paddle
    fill_round_rect(buf, w, h, int(w*0.85 - pw), int(h*0.36), pw, ph, pw//2, (255, 77, 148, 1.0))
    # Ball trail + luminous ball
    fill_circle(buf, w, h, w*0.44, h*0.54, max(4, w*0.02), (255, 255, 255, 0.25), glow=4)
    fill_circle(buf, w, h, w*0.51, h*0.48, max(5, w*0.028), (255, 255, 255, 0.5), glow=6)
    fill_circle(buf, w, h, w*0.59, h*0.42, max(7, w*0.038), (255, 255, 255, 1.0), glow=16)
    write_png(out_path, w, h, buf)

make_art(320, 180, 'res/drawable-xhdpi/banner.png')
make_art(192, 192, 'res/drawable-xhdpi/ic_launcher.png')
print('Generated banner.png and ic_launcher.png')
PY

"$JAVA_HOME/bin/javac" --release 8 -classpath "$tools/android.jar" -d build/classes src/com/pi/tvgames/*.java
"$JAVA_HOME/bin/jar" --create --file build/classes.jar -C build/classes .
"$JAVA_HOME/bin/java" -cp "$tools/r8.jar" com.android.tools.r8.D8 --min-api 26 --lib "$tools/android.jar" --output build/dex build/classes.jar
"$tools/root/usr/bin/aapt" package -f -0 arsc -M AndroidManifest.xml -S res -I "$tools/android.jar" -F build/unsigned.apk
python3 - <<'PY'
import zipfile
with zipfile.ZipFile('build/unsigned.apk', 'a', compression=zipfile.ZIP_DEFLATED) as z:
    z.write('build/dex/classes.dex', 'classes.dex')
PY
if [[ ! -f build/debug.keystore ]]; then
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore build/debug.keystore -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=TV Games Local Development' >/dev/null 2>&1
  chmod 600 build/debug.keystore
fi
cp build/unsigned.apk build/TVGames.apk
"$JAVA_HOME/bin/jarsigner" -keystore build/debug.keystore -storepass android -keypass android -sigalg SHA256withRSA -digestalg SHA-256 build/TVGames.apk androiddebugkey >/dev/null
echo 'Built android/build/TVGames.apk'
