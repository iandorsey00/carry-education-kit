import { messages } from "./messages.mjs";

// zh, zh-Hans, zh-CN and zh-SG use Simplified Chinese. Other languages
// (including explicit Traditional Chinese) fall back to English.
export function supportedLocale(language) {
  const tag = String(language ?? "").toLowerCase().replace(/_/g, "-");
  if (!/^zh(?:-|$)/.test(tag)) return "en";
  if (/(?:^|-)hant(?:-|$)/.test(tag)) return "en";
  if (/(?:^|-)hans(?:-|$)/.test(tag)) return "zh-CN";
  if (!/(?:^|-)(?:tw|hk|mo)(?:-|$)/.test(tag)) return "zh-CN";
  return "en";
}
export function translate(locale, key, params = {}) {
  params ??= {};
  const template = locale === "zh-CN" && Object.hasOwn(messages, key) ? messages[key] : key;
  return template.replace(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g, (marker, name) =>
    Object.hasOwn(params, name) ? (Array.isArray(params[name]) ? translate(locale, ...params[name]) : String(params[name])) : marker);
}
export const translator = language => (key, params) => translate(supportedLocale(language), key, params);
