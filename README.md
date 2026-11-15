# Birthday surprise

A small static web page: countdown, quotes, star tunnel, a prank, and a flower at the end.
No build step and no dependencies. Plain HTML, CSS and JavaScript.

```
index.html        page markup
css/style.css     all styling
js/config.js      names, texts, colors, media paths  <- edit this
js/main.js        the animation and sound logic
assets/           images, sounds and the scare video
```

## Customize
Open `js/config.js` and change `name`, `date`, `quotes`, `finalText`, `from`, `note`, `secret`
and `flowerColor`. To use your own media, replace the files in `assets/`
(or point the `cat`, `laugh`, `scareAudio`, `scareVideo`, `scareImage` options at other paths or URLs).

## Run locally
Browsers block loading sound and video files when you double-click a page, so use a small server:

```
npx serve .
```
then open the address it prints (for example http://localhost:3000).

## Deploy
**Vercel:** push to GitHub, then Add New > Project > import the repo. Framework Preset: Other.
Leave build command and output directory empty, then Deploy.

**GitHub Pages:** Settings > Pages > Deploy from a branch > main / (root).

## Notes
- Sound starts only after the first tap on "Click to Start" (browser rule).
- Open the link in Safari or Chrome, not inside an in-app browser.
