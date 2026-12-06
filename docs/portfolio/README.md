# Portfolio screenshots

These are curated screenshots of the actual Course Builder and offline reader. All scenes use the repository's fictional meeting and library examples and synthetic drafts defined in the capture script. No private courses, external services, or production accounts are used.

| Screenshot | Purpose |
| --- | --- |
| [01-course-builder.png](screenshots/01-course-builder.png) | Organize a course and edit a single-choice question. |
| [02-learn-from-a-source.png](screenshots/02-learn-from-a-source.png) | Prepare a starter and AI generation request from a fictional transcript. |
| [03-source-linked-reader.png](screenshots/03-source-linked-reader.png) | Read a card and inspect its numbered source citations. |
| [04-author-review.png](screenshots/04-author-review.png) | Jump between cards, reveal answer keys, and run QA checks. |
| [05-course-complete.png](screenshots/05-course-complete.png) | Review takeaways and practice outcomes, and download an opt-in learner copy. |

## Capture or verify

Run from the repository root:

```sh
npm ci
npx playwright install chromium
npm run portfolio:capture
```

The capture command creates a temporary loopback-only builder, opens a clean Chromium context, loads only explicit fictional fixtures, runs browser checks, writes the seven PNGs, and removes temporary exports. It uses light mode, English (US) and Simplified Chinese, UTC, reduced motion, and 2x device scale. Builder scenes use 1440px-wide viewports; reader scenes use 1080px-wide viewports with taller heights to keep the references, QA answer key, and completion content visible. The screenshots are viewport captures, not altered mockups.

To use a compatible installed Chromium instead of the bundled Playwright browser, set `PORTFOLIO_CHROMIUM_EXECUTABLE` to its executable path.

Run the same browser interaction checks without changing screenshots:

```sh
npm run test:browser
```

The unit and integration suite remains separate: `npm test`. Screenshot captures are not visual regression baselines. Install a CJK font such as Noto Sans CJK SC for Chinese captures. When refreshing them, review every image for readability, focus/pending artifacts, and privacy before committing. Do not substitute an internal transcript or private course for these fixtures.
