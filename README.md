# TV Games Hub

Minimal arcade multiplayer games on the TV, with your phones as controllers. It runs on **Amazon Fire TV** and on **Samsung TVs**, from the same games.

## Two TVs, the same games

| | Fire TV | Samsung TV |
|---|---|---|
| **Folder** | [`firetv/`](firetv/README.md) | [`samsung/`](samsung/README.md) |
| **Home menu** | Glass Launcher, with a Games button added to it | Its own menu, *My Home*, with apps, weather and games |
| **Where the games run** | On a Raspberry Pi or computer at home | On the TV itself, no server |
| **What you install** | The server and a small Android app | One Tizen app |
| **Friends from far away** | Yes, with Tailscale | No, same room |

## What is where

```
firetv/        only Fire TV: the app and the launcher button
samsung/       only Samsung: the home menu and the app

src/engines/   shared: rules of the games
src/rooms.mjs  shared: players and rooms
public/        shared: TV screens, phone controller, drawings, sounds
catalog/       shared: name and number of players of each game
test/          shared: automatic tests

src/server.mjs, tv-games.service   the server, used by Fire TV
```

**The games exist only once.** Change them in `src/engines/` and `public/`, and both TVs get the change: on Fire TV restart the server, on Samsung run `samsung/build.sh` and `samsung/deploy.sh` again.

---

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

## Architecture of the Fire TV version

- **Fire TV App (`firetv/app/`)** — Lightweight native Android TV wrapper (`com.pi.tvgames`) running hardware-accelerated Chromium WebView fullscreen with `FLAG_KEEP_SCREEN_ON` and direct Fire TV D-pad remote key forwarding.
- **Glass Launcher Integration (`firetv/launcher-patch/GamesPillHelper.java`)** — Adds a native `Games` pill directly to the top bar of `com.ivantrj.glasslauncher` without modifying existing dock apps or `HomeButtonService`.
- **Multiplayer Server (`src/`)** — Node.js + `ws` authoritative game engines (`pong.mjs`, `kart.mjs`, `wordle.mjs`, `connect4.mjs`, `impostor.mjs`, `globle.mjs`), room manager with private per-player snapshots, offline SVG QR generator, and persistent install catalog (`catalog/*/manifest.json`).
- **Phone Controller (`public/phone.*`)** — Zero-install web controller for iOS Safari & Android Chrome:
  - **Home Wi-Fi (LAN) — No VPN required:** `http://<PI_LAN_IP>:8099/`
  - **LAN HTTPS (for Wi-Fi Gyroscope Tilt Steering):** `https://<PI_LAN_IP>:8450/` (auto-generated local CA downloadable at `/cert`)
  - **Tailscale VPN (for remote friends):** `http://<TAILSCALE_IP>:8099/` or Tailscale Serve HTTPS (`https://<TAILSCALE_HOST>:8449/`) — includes a toggleable live 60fps **Screen** mirror so remote friends can play even without seeing the TV.

---

## Fire TV: quick start

```bash
npm install
npm start
```

Run tests, with the server running in another terminal:

```bash
npm test
# or against the Raspberry Pi:
LAN=http://<PI_LAN_IP>:8099 npm test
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
cd firetv/app
./build.sh
# Install via ADB:
adb install -r build/TVGames.apk
```

---

## Contributors

- [Andrea Bonarrigo](https://github.com/WaverAndrew) (`@WaverAndrew`)
- [Daniele Gilardoni](https://github.com/DaniGilardoni) (`@DaniGilardoni`)
- [Dario Moscatello](https://github.com/DarioMoscatello) (`@DarioMoscatello`)
