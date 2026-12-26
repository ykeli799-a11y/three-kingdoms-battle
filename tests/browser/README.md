# Browser gameplay tests

These tests launch the real static game page in Chromium and exercise the game UI at desktop and mobile viewport sizes.

Run locally:

```sh
npm install --no-save @playwright/test
npx playwright install chromium
npx playwright test
```

The Playwright web server serves the repository root, so the test uses the same relative asset paths as the deployed GitHub Pages game. Failed runs retain screenshots, video, and traces as GitHub Actions artifacts.
