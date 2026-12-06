import { messages } from "./messages.mjs";
import { supportedLocale, translate } from "./core.mjs";
import { diagnostic } from "./diagnostics.mjs";

const storageKey = "carry-interface-language";
let preferred;
try { preferred = localStorage.getItem(storageKey); } catch { /* Storage may be disabled. */ }
let locale = preferred === "en" || preferred === "zh-CN" ? preferred : supportedLocale(navigator.language);
export const t = (key, params) => translate(locale, key, params);
export const currentLocale = () => locale;
export const errorText = message => diagnostic(locale, message);

// Capture only the original, static interface, before inserting any authored
// content. Never translate arbitrary DOM text, file contents, or draft values.
// Keep the native file picker and its accessible name, but provide our own
// localized visible trigger. The operating-system dialog remains native.
export function decorateFileInput(input, key = "Choose file") {
  const wrapper = document.createElement("span");
  wrapper.className = "file-picker";
  const visible = document.createElement("span");
  visible.className = "file-picker-button";
  visible.textContent = t(key);
  visible.setAttribute("aria-hidden", "true");
  input.classList.add("native-file");
  input.before(wrapper);
  wrapper.append(visible, input);
  return visible;
}

export function setupBuilderLanguage(onChange = () => {}) {
  const nodes = [];
  for (const input of document.querySelectorAll('input[type="file"]:not([hidden])')) {
    const key = input.hasAttribute("webkitdirectory") ? "Choose folder" : "Choose file";
    const visible = decorateFileInput(input, key);
    // The original static snapshot is in English, independent of UI locale.
    visible.textContent = key;
  }
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const initial = node.textContent;
    const key = initial.trim();
    if (Object.hasOwn(messages, key)) nodes.push(() => { node.textContent = initial.replace(key, () => t(key)); });
  }
  for (const node of document.querySelectorAll("[aria-label], [placeholder], [title]")) {
    for (const attribute of ["aria-label", "placeholder", "title"]) {
      const key = node.getAttribute(attribute);
      if (key && Object.hasOwn(messages, key)) nodes.push(() => node.setAttribute(attribute, t(key)));
    }
  }
  const picker = document.getElementById("interface-language");
  function apply() {
    document.documentElement.lang = locale;
    picker.value = locale;
    nodes.forEach(update => update());
  }
  picker.addEventListener("change", () => {
    locale = supportedLocale(picker.value);
    try { localStorage.setItem(storageKey, locale); } catch { /* Still usable in memory. */ }
    apply();
    onChange();
  });
  apply();
}
