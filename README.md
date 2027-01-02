# Fire TV Games Hub

A minimal arcade multiplayer **Games Hub** for Amazon Fire TV + phones over **local Wi-Fi (LAN)** and **Tailscale VPN** — backed by a 60Hz Node.js WebSocket server on Raspberry Pi.

Built with a strict 3-color design system (**Black `#0A0A0C`**, **White `#FFFFFF`**, **Electric Vermilion `#FF4D1A`**), a single geometric typeface (**Outfit**), pill-only controls, zero divider lines, and a floating white rounded bottom bar with a raised center action button on both the TV and phone.

---

## Screenshots (Captured on Fire TV)

### Fire TV Home Screen (`Games` Pill in Glass Launcher)
![Fire TV Home with Games Pill](screenshots/01-tv-home-games-pill.png)

### Games Hub & Built-in Game Installer
| Installed Games | Install Games Store |
|---|---|
| ![TV Games Hub](screenshots/02-tv-hub.png) | ![Install Games Store](screenshots/03-tv-install-store.png) |

### Pong Lobby (LAN QR Code + Room Code) & Live Match
| Pong Lobby & QR | Live 2-Player Pong |
|---|---|
| ![Pong Lobby QR](screenshots/04-pong-lobby-qr.png) | ![Live Pong Match](screenshots/05-pong-live.png) |

### Kart (Top-Down Arcade Racer) & Multiplayer Wordle
| Live 4-Kart Circuit Race | Live Spoiler-Free Wordle Race |
|---|---|
| ![Kart Live](screenshots/06-kart-live.png) | ![Wordle Live](screenshots/07-wordle-live.png) |

### Globle (3D Spinning Globe) & Worldle (Country Silhouette)
| 3D Orthographic Globle | Worldle Country Silhouette |
|---|---|
| ![Globle 3D Live](screenshots/08-globle-3d-live.png) | ![Worldle Silhouette Live](screenshots/09-worldle-shape-live.png) |

---

## Games Included

| Game | Players | Type | Default State | Highlights |
|---|---:|---|---|---|
| **Pong** | 1–4 | Arcade | Installed | 1P vs AI, 1v1, or 2v2 teams, spin physics, power-ups, phone touch track & tilt mode, live phone mirror |
| **Globle / Worldle** | 1–6 | Geo | Installed | Real 3D spinning globe (173 Natural Earth countries) with heat-map coloring + toggleable **Worldle** country silhouette mode, Haversine distance (`km`), compass arrow, proximity `%`, and instant phone autocomplete |
| **Kart** | 1–4 | Race | Installed | Mario-Kart-style top-down circuit racer (Grand & Oval tracks), boost pads, `?` item boxes (Turbo / Mine / Shield), 3 laps, **phone gyroscope tilt steering** |
| **Wordle** | 1–6 | Word | Installed | Real-time multiplayer Wordle race; spoiler-free colored tile grids on TV while each phone shows its own private letters + colored QWERTY keyboard |
| **Connect 4** | 1–2 | Board | Installable | Classic 7×6 board, 2P on phones or 1P vs AI, live column drop pills |
| **Impostor** | 3–8 | Party | Installable | Social deduction word game; every phone secretly receives the word except 1 random Impostor, live 1-word clue pills on TV, secret phone voting |

---

## Architecture

- **Fire TV App (`android/`)** — Lightweight native Android TV wrapper (`com.pi.tvgames`) running hardware-accelerated Chromium WebView fullscreen with `FLAG_KEEP_SCREEN_ON` and direct Fire TV D-pad remote key forwarding.
- **Glass Launcher Integration (`launcher-patch/GamesPillHelper.java`)** — Adds a native `Games` pill directly to the top bar of `com.ivantrj.glasslauncher` without modifying existing dock apps or `HomeButtonService`.
- **Multiplayer Server (`src/`)** — Node.js + `ws` authoritative game engines (`pong.mjs`, `kart.mjs`, `wordle.mjs`, `connect4.mjs`, `impostor.mjs`), room manager with private per-player snapshots, offline SVG QR generator, and persistent install catalog (`catalog/*/manifest.json`).
- **Phone Controller (`public/phone.*`)** — Zero-install web controller for iOS Safari & Android Chrome:
  - **Home Wi-Fi (LAN) — No VPN required:** `http://<PI_LAN_IP>:8099/`
  - **LAN HTTPS (for Wi-Fi Gyroscope Tilt Steering):** `https://<PI_LAN_IP>:8450/` (auto-generated local CA downloadable at `/cert`)
  - **Tailscale VPN (for remote friends):** `http://<TAILSCALE_IP>:8099/` or Tailscale Serve HTTPS (`https://<TAILSCALE_HOST>:8449/`) — includes a toggleable live 60fps **Screen** mirror so remote friends can play even without seeing the TV.

---

## Quick Start

```bash
npm install
npm start
```

Run tests:

```bash
npm test
```

### Systemd Service (Raspberry Pi)

```bash
sudo cp tv-games.service /etc/systemd/system/tv-games.service
sudo systemctl daemon-reload
sudo systemctl enable --now tv-games.service
```

### Optional: Phone Gyroscope Tilt Steering over Pure LAN

iOS Safari requires HTTPS to access `DeviceOrientationEvent` (gyroscope):
1. On your iPhone over home Wi-Fi, open `http://<PI_LAN_IP>:8099/cert` and install the profile (**Settings → General → VPN & Device Management**), then enable trust under **Settings → General → About → Certificate Trust Settings**.
2. Open `https://<PI_LAN_IP>:8450/` (or tap **Tilt → Open HTTPS** in the controller) and tap **Tilt** to steer **Kart** or **Pong** by tilting your phone!
3. *(Alternatively, if connected to Tailscale Serve HTTPS on `:8449`, Tilt works immediately without installing a LAN certificate.)*

### Build Fire TV APK

```bash
cd android
./build.sh
# Install via ADB:
adb install -r build/TVGames.apk
```

---

## Contributors

- [Andrea Bonarrigo](https://github.com/WaverAndrew) (`@WaverAndrew`)
- [Daniele Gilardoni](https://github.com/DaniGilardoni) (`@DaniGilardoni`)
- [Dario Moscatello](https://github.com/DarioMoscatello) (`@DarioMoscatello`)
