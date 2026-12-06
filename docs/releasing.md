# Releasing the kit

Use the shared [release checklist](https://github.com/iandorsey00/guidelines/blob/main/docs/release-checklist.md) and choose an appropriate release depth. For a full release:

1. Review the intended changes and keep private transcripts, local course exports, learner records and credentials out of the checkout and commit. Use only fictional examples for screenshots.
2. Update the English and Simplified Chinese README, workflow/specification where applicable, and both changelogs. Bump the package version and lockfile together with `npm version <version> --no-git-tag-version`.
3. Run `npm ci`, `npm test` and `npm audit`. Run `npm run test:browser` with a Playwright Chromium installation (see [capture instructions](portfolio/README.md)), and refresh screenshots with `npm run portfolio:capture` when the visual workflow changes.
4. Validate all example packages, export a learner and QA HTML file and review offline functionality. Check version and lockfile consistency, diff hygiene and the staged files before committing.
5. Commit and push the reviewed branch without force. Check the remote commit matches. No deployment is needed: the kit is a local Node.js tool and its exported HTML files are standalone.

For rollback, retain an earlier working checkout or select the previous release commit in a separate checkout, run `npm ci` there and re-export the canonical course. Keep matching HTML and practice-record versions; an exported file is independent of later kit changes.
