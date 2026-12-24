<img src="build/icon.png" width="96" alt="">

# Seer – PoE2 Price Overlay

**English** · [Українська](README.uk.md)

A price overlay for Path of Exile 2 (Windows and Linux; macOS builds are configured but untested). It draws prices right on top of the items on your screen and checks single items on the official trade site.

Seer is passive: it reads the clipboard and takes a screenshot when you press the hotkey. It does not read game memory and does not press keys or click for you.

## Install on Windows

Download the installer or the portable version from [Releases](https://github.com/vo1/poe2-seer/releases/latest). The files are not signed, so SmartScreen may warn on the first start: **More info → Run anyway**.

## Scan the screen: Alt+`

Open one of the screens below in the game and press **Alt+`** (the ~ key; **Option+`** on a Mac). Press it again to hide the prices.

| Screen | What you get |
|---|---|
| Stash and inventory | price of every recognised item |
| Seer's shop, Ritual (Favours), War Spoils | the same, plus a list of the best goods |
| Runeshape Combinations | price of each reward, the best one highlighted |

- Recognises about 640 stackable items (currency, runes, essences, omens…) and about 500 uniques by their pictures.
- Works with keyboard and gamepad UI. The shops have been set up for the gamepad UI.
- Greater and Perfect currency is told apart by the roman numeral (II, III) on the icon.
- **≈** means several items share one icon and can't be told apart, so the price may be for another one. **?** means there is no price or the name could not be read.
- Prices of uniques are typical ones: rolls, corruption and sockets are not counted.
- Rare and magic gear can't be priced by picture; use Ctrl+C.
- Quad tabs are recognised poorly for now.
- Drag the summary with the right mouse button; double right click puts it back.

## Check one item: Ctrl+C

Hover an item in the game and press **Ctrl+C**. Seer opens next to the cursor with the cheapest listings from the trade site. Turn mods on or off, change the minimums and search again. Every checked item is also added to the **List** tab, sorted by price.

**Ctrl+Shift+Space** shows or hides the window, **Esc** closes it.

## Requirements

- The game in **Windowed Fullscreen**, English client.
- macOS: allow **Screen Recording** in System Settings → Privacy & Security.
- The interface is in English; Ukrainian can be chosen in the tray menu → **Language**.
- Any shortcut can be switched off in the tray menu → **Shortcuts**. For example, turn off Ctrl+C to keep only the prices on the screen.
- Seer asks GitHub for a newer version at start and twice a day, and tells you when there is one. It does not download or install anything by itself.

## Run and build

Needs Node.js 20+.

```
npm install
npm start
npm test
npm run dist:win    # installer and portable .exe in dist/
npm run dist:linux  # AppImage and .deb, build on Linux
npm run dist:mac    # .dmg and .zip, must be built on a Mac
```

The builds are not signed, so Windows and macOS warn on the first start.

## Linux

Tested in a container with an X11 session and with Wayland + XWayland (Weston), on game screenshots rather than the running game.

- From source: `npm run start:linux`.
- In a Wayland session Seer runs through XWayland and photographs only the game window. That needs the game to be an XWayland window (the default for Proton) in fullscreen.
- If the desktop already uses Alt+\` (GNOME does), set another key in `~/.config/Seer/settings.json`, for example `"scanKey": "Alt+F1"`, and restart. Or scan from the tray menu.
- GNOME shows tray icons only with the AppIndicator extension.
- Steam Deck's Game Mode (gamescope) is not supported: use Desktop Mode.

## How it is organised

- `src/economy/` – prices: `poe-ninja.js` (stackables), `poe2scout.js` (uniques), cached for 30 minutes.
- `src/scanner/layouts/` – one class per kind of screen. A new grid shop is a few lines on top of `CommonGridShop`, see `ritual-shop.js`.
- `src/i18n/` – translations. Texts in the code are English.
- `test/selftest/` – recognition checks on real screenshots: `FILE=ritual-shop.webp npm run selftest:labels -- "Conquerors of Wraeclast"` (bash; pass the current league).

## Credits

Prices: [poe.ninja](https://poe.ninja), [poe2scout](https://poe2scout.com) and the official trade site. Text recognition: [tesseract.js](https://github.com/naptha/tesseract.js).

This product isn't affiliated with or endorsed by Grinding Gear Games in any way. Path of Exile is a trademark of Grinding Gear Games; the game images in `test/selftest/` belong to them. The code is under the [MIT license](LICENSE).
