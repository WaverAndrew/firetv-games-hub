# Samsung TV version

Runs the whole Games Hub **on the TV itself**: no Raspberry Pi, no server. It also brings its own home menu, **My Home**, with the clock, the weather, your apps and the games.

Made and tested on a Samsung UE43CU7190 (Tizen 8).

```
 Samsung TV                                   Phone
 ┌───────────────────────────────┐            ┌──────────────────────┐
 │ My Home ─► games + game rules │ ◄─ WebRTC ─│ controller web page  │
 └───────────────────────────────┘            └──────────────────────┘
```

The phone opens its page from a public web address, shown as a QR code on the TV. A free public service (PeerJS) only introduces the phone to the TV. The game itself goes directly from one to the other.

## What is in this folder

| Folder | What it does |
|---|---|
| `menu/` | My Home: tiles, clock, weather, settings, and coming back with the Home button |
| `menu/logos/` | Logos of the streaming apps |
| `games/` | Runs the shared games inside the TV, in place of the server |
| `phone/` | Connects the phone page to the TV, and the page to customize My Home |
| `app/` | App settings for Tizen (`config.xml`) and the icon |
| `build/` | The result of `./build.sh` (not in git) |

The games, their screens and the phone pads are **not** here. They are shared with the Fire TV version, in [`src/`](../src) and [`public/`](../public).

## Install it on your TV

You need a computer on the same Wi-Fi with [Node.js](https://nodejs.org) and [Tizen Studio](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html) with the TV extensions. After that the computer is no longer needed.

1. **Put the TV in developer mode.** Open *Apps* on the TV, type `12345` on the remote, switch Developer mode on, enter the address of your computer, and restart the TV.
2. **Create a Samsung certificate.** In Tizen Studio open *Certificate Manager*, create a profile of type *Samsung / TV* called `TvGames`, and add your TV to it.
3. **Build:**
   ```bash
   cd samsung
   PHONE_URL=https://danigilardoni.github.io/tv-games-controller/ ./build.sh
   ```
   `PHONE_URL` is where the phone page is hosted. This one works for everybody. To host your own, put the contents of `build/phone` on any https site, such as GitHub Pages, and use its address.
4. **Install:**
   ```bash
   TV_IP=192.168.x.x ./deploy.sh
   ```
5. **Optional, open it when the TV turns on:** in the TV settings, turn on the option that starts the last used app.

When you change something the phone uses (`public/phone.*` or `phone/`), update the hosted `build/phone` too.

## Good to know

- **Home button:** Samsung does not let apps take over the Home button. My Home notices when Samsung's screen opens and comes back by itself, in about 2 to 3 seconds. The **Samsung** button in the menu leads to Samsung's own screen.
- **Customize:** choose **Personalizza** and scan the code to change the name, city, background, pictures, order and hidden apps.
- **Language:** Italian by default, English in the settings.
- **Tilt steering:** works without certificates, because the phone page is on https.
- **Another TV:** apps that are not installed are not shown. To add one, put it in `menu/home-apps.mjs`.
- **Logos:** the files in `menu/logos/` are trademarks of their owners and only mark the tiles that open their apps. They come from Wikimedia Commons.
