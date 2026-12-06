import { messages } from "./messages.mjs";
import { supportedLocale, translate } from "./core.mjs";
import { diagnostic, getDiagnosticTemplates } from "./diagnostics.mjs";
const escape = text => String(text).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));

// Only trusted UI templates receive localization markers. The Markdown,
// authored answers, course titles and source excerpts are not translated.
export function readerUi(language) {
  const locale = supportedLocale(language);
  const text = (key, params) => escape(translate(locale, key, params));
  const descriptor = (key, params) => escape(JSON.stringify([key, params]));
  const marker = (key, params) => ` data-ui="${descriptor(key, params)}" lang="${locale}"`;
  const ui = (key, params) => `<span${marker(key, params)}>${text(key, params)}</span>`;
  const attr = (name, key, params) => ` ${name}="${text(key, params)}" data-ui-${name}="${descriptor(key, params)}"`;
  return { locale, ui, attr, text, marker };
}

// Inlined in an offline HTML export, with the catalog and translator bundled
// under the existing script hash. UI-only overrides don't change course data,
// the current card, entered answers, practice identity, or file links.
function initializeReaderLanguage(initialLocale) {
  let locale = initialLocale;
  const t = (key, params) => translate(locale, key, params);
  const updates = new WeakMap();
  function uiText(node, compute) {
    if (!node) return;
    // Compute functions keep dynamic messages (e.g. feedback and QA results)
    // correct even when the reader's language is changed mid-session.
    node.textContent = compute();
    node.lang = locale;
    node.dataset.liveUi = "true";
    updates.set(node, compute);
  }
  function apply() {
    for (const node of document.querySelectorAll("[data-ui]")) {
      node.textContent = t(...JSON.parse(node.dataset.ui));
      node.lang = locale;
    }
    for (const attr of ["aria-label", "label", "title"]) {
      for (const node of document.querySelectorAll(`[data-ui-${attr}]`)) {
        node.setAttribute(attr, t(...JSON.parse(node.getAttribute(`data-ui-${attr}`))));
      }
    }
    for (const node of document.querySelectorAll("[data-live-ui]")) {
      const compute = updates.get(node);
      if (!compute) continue;
      node.textContent = compute();
      node.lang = locale;
    }
    const title = document.querySelector("title");
    if (title?.dataset.authorTitle) title.textContent = title.dataset.authorTitle + " · " + t("Author Review");
  }
  const picker = document.getElementById("interface-language");
  picker.value = locale;
  picker.addEventListener("change", () => {
    locale = supportedLocale(picker.value);
    apply();
    window.dispatchEvent(new Event("carry-locale-change"));
  });
  return { t, uiText, errorText: message => diagnostic(locale, message) };
}
export function readerLanguageScript(locale) {
  // These functions have no external dependencies other than the dictionary
  // and diagnostic template table, which are included locally.
  const diagnosticCode = `const diagnosticTemplates = (${getDiagnosticTemplates.toString()})();\nconst diagnostic = ${diagnostic.toString()};`;
  return `const messages = ${JSON.stringify(messages).replace(/</g, "\\u003c")};\nconst supportedLocale = ${supportedLocale.toString()};\nconst translate = ${translate.toString()};\n${diagnosticCode}\nconst { t, uiText, errorText } = (${initializeReaderLanguage.toString()})(${JSON.stringify(locale)});\n`;
}
