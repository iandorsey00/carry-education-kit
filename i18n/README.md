# Interface localization

English is the source message language and Simplified Chinese is the supported translation. `messages.mjs` is the shared reviewed catalog; keep message IDs stable and retain named interpolation parameters. `core.mjs` resolves supported locale tags. Explicit Simplified Chinese script tags take precedence over region; unsupported languages, including Traditional Chinese, fall back to English.

- Both builder pages capture only their static interface text before inserting authored files. Dynamic editor controls use `t()`. The browser's language is the first-run default; an explicit choice is remembered in local storage, independent of the course language.
- The reader renders its UI messages and accessible labels with explicit localization markers. Its script bundles the catalog and translator under the existing CSP hash, so the selector works offline and does not rebuild the course, alter evidence, clear responses or change the loaded practice identity. Mark only UI copy, never arbitrary authored Markdown or answer text.
- Generated starter material and the AI generation contract follow the requested learning language. The contract retains schema fields and original source text. Canonical IDs, paths, format versions and data schemas are language-independent.
- `diagnostics.mjs` localizes known local validation templates, preserving exact paths, identifiers and low-level parser details. CLI messages follow the system locale or `CARRY_UI_LANGUAGE`. Browser/OS dialogs and underlying library technical details are not controlled by the application.
- Add or update translations alongside every new UI message. Run `npm test` for locale/placeholder/diagnostic tests and `npm run test:browser` for both locales, including live switching and round-tripping editable learner copies. Use only fictional fixtures for screenshot refreshes.

Do not translate source quotations automatically. A new language should receive human review of its UI catalog and authored examples.
