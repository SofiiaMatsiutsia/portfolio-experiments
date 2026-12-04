# Portfolio experiments

This is the source for the portfolio at [www.matsiutsia.com](https://www.matsiutsia.com/). The site is static; Vercel serves the files directly using the clean-URL settings in `vercel.json`.

The homepage lives in `index.html`. The former homepage is archived as `old-home.html` and is available directly at `/old-home`.

## Garden

`garden.html` is the published Garden at `/garden`. The former local playground URL redirects there. `garden.css`, `garden.js`, and the desktop-only `garden-navigation.css` own the layout and behavior. The editing panel and its saved browser settings are no longer loaded; the chosen three-equal-column layout, 17px Medium headings, 13px descriptions, and subtle shadows are authored in the page and stylesheet.

The collection has nine cards: four Prototype, one Research, and four Media. The standalone blue-haired portrait remains deferred in an inert template. Cards use one column below 540px, two columns through 1024px, and three equal columns above 1024px, with 20px gaps and masonry packing. At 1024px and below, bottom filters and Back replace the desktop menu with 16px margins beyond device safe areas and 44px touch targets. Labels stay visible while the measured group fits, then all filters switch to icons. Direct visits use Home as the Back fallback. Filtering updates the counts without adding browser history; reduced motion selects the filter immediately.

Artwork opens in the shared `image-gallery.js` / `image-gallery.css` viewer used by Home, with thumbnails, keyboard navigation, and focus restoration. Clicking or tapping enlarged artwork advances within its collection; the last image wraps to the first, and single-image collections have no next action. Image switches keep an opaque underlay, and source fans hold their pose during gallery transitions. Garden fans spread on pointer hover; keyboard focus uses a still stack and a small caption marker. Reduced motion keeps the stacks stationary. External project arrows move subtly on pointer hover. Video previews share `video-controls.js` / `video-controls.css`, with play/pause and seeking; they pause when offscreen, filtered, hidden, or behind the gallery. Reduced motion starts them paused.

Local card images, posters, and category icons live in `assets/images/garden-playground/`. The older artwork assets remain available for existing links.

## Archived homepage intro

The homepage writes the inline signature over the shared blue for 1 second, holds for 250ms, then reveals the page through pastel rings over 1.75 seconds. The normal sequence never waits for fonts or media. A six-second watchdog releases the page if the controller fails to initialize; once it starts, its watchdog uses the remaining animation time plus 600ms. Reduced motion uses a static signature and a 180ms fade; Escape skips the intro.

The intro plays on every homepage visit, including reloads, ordinary navigation, and back/forward restoration. Its settings live in `homepage-intro-settings.js`. Completion is saved in `sessionStorage` under `portfolio:homepage-intro:v1` so the replay policy can be changed later without replacing the controller. Explicit `waitForAssets: true` overrides retain the optional bounded readiness mode.

The showcase initially loads WebP posters and the small Housing Anywhere image. Video sources stay in `data-src` until the intro ends and the tile becomes visible, including tiles in the duplicated loop. Hidden previews pause. Reduced motion and `navigator.connection.saveData` keep posters without automatic video downloads. Original GIF/PNG assets remain available for other pages. Homepage footer scripts defer in dependency order so their downloads cannot delay the intro controller.

Run the regression checks with `node --test scripts/*.test.mjs` and `python3 scripts/check-interface.py`.

## Case studies and typography

`typography.css` supplies SF Pro Display and the shared heading hierarchy. Product demos retain their own fonts. `work/case-study.css` contains the common reading layout; the verification and payout stylesheets contain their project-specific media treatments.

Mark each contents destination with a unique `id` and `data-case-section="Label"`; optional `data-case-color` selects a palette color. `initCaseToc()` builds the compact menu from these sections in document order. Keep the matching `data-toc-fallback` anchor links usable without JavaScript. Previous/next links follow the six published case studies in Work-page order.

The copy timeline commits one of five stages immediately and animates only the diagram. Scroll messages still use `verification-copy:progress` (0–100), quantized to 25-point intervals. Manual selection takes priority until the figure fully leaves and re-enters the viewport; focused controls retain priority. `scripts/milestone-timeline.test.mjs` covers these interactions and the parent/iframe bridge.

## Link waves

The drawn-underlined links on Home and About swap to a static sine wave on hover or keyboard focus. Shared wave settings live at the top of `underlined-links.js`. Both resting and hover strokes are 1.3px thick.

## Publishing

- Canonical Git repository: `https://github.com/SofiiaMatsiutsia/portfolio-experiments.git`
- Production project: `matsiutsia-com` on Vercel
- Production branch: `main`

Pushing a commit to GitHub `main` triggers the Vercel production deployment. Check the deployment status in the Vercel project before treating a release as live. For this checkout, `git remote -v` should show the GitHub URL for both fetch and push. If an older checkout still points to `origin.cursor.com`, update it with:

```sh
git remote set-url origin https://github.com/SofiiaMatsiutsia/portfolio-experiments.git
git fetch origin main
```

Cursor Origin is not the publishing remote for this project. It rejects pushes from free Cursor accounts and is not connected to this Vercel production project.

## HCI Reading Club presentation

`direct-manipulation/` is the static export of the 32-slide Direct Manipulation presentation. The Talks card opens it in a new tab; its bottom-left link returns to `https://www.matsiutsia.com/`. The card cover preserves the supplied screenshot’s full aspect ratio.

The editable Next.js source is maintained separately in `~/Documents/ChatGPT/presentation Direct Manipulation`. For this publication, a temporary copy was built with `basePath: "/direct-manipulation"`, local image URLs prefixed with the same path, and the return link in the presentation shell. Run its tests, TypeScript check, and production build, then copy the resulting `out/` contents into `direct-manipulation/` when updating the deck.
