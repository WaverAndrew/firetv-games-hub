# Fire TV version

The games open from a **Games** button in the top bar of Glass Launcher. They run on a small server at home, such as a Raspberry Pi.

| Folder | What it does |
|---|---|
| `app/` | The Android app that shows the games full screen and passes on the remote's buttons |
| `launcher-patch/` | Adds the Games button to Glass Launcher |

The server is [`src/server.mjs`](../src/server.mjs). The games and the phone controller are shared with the Samsung version, in [`src/`](../src) and [`public/`](../public).

Before building, set the address of your server in `HUB_URL`, in `app/src/com/pi/tvgames/GamesActivity.java`. The tools folder at the top of `app/build.sh` must match your computer too.

Installation steps: [Fire TV quick start](../README.md#fire-tv-quick-start).
