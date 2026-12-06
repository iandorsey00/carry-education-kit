import { messages } from "./messages.mjs";
import { translate } from "./core.mjs";

// Diagnostics originate in the local implementation, not in course prose.
// Translate known templates and retain exact paths, IDs and parser details.
export function getDiagnosticTemplates() { return Object.keys(messages).filter(key => key.includes("{")).map(key => {
  const names = [];
  const regex = key.split(/(\{[A-Za-z][A-Za-z0-9]*\})/g).map(part => {
    if (/^\{[A-Za-z][A-Za-z0-9]*\}$/.test(part)) { names.push(part.slice(1,-1)); return "(.+?)"; }
    return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }).join("");
  return { key, names, regex: new RegExp("^" + regex + "$", "s") };
}); }
const diagnosticTemplates = getDiagnosticTemplates();
export function diagnostic(locale, message) {
  if (locale !== "zh-CN" || typeof message !== "string") return message;
  function one(line) {
    if (Object.hasOwn(messages, line)) return translate(locale, line);
    for (const { key, names, regex } of diagnosticTemplates) {
      const match = line.match(regex);
      if (!match) continue;
      const params = Object.fromEntries(names.map((name, i) => [name, match[i + 1]]));
      for (const name of ["kind", "label", "type", "state", "actual"]) if (params[name] && Object.hasOwn(messages, params[name])) params[name] = translate(locale, params[name]);
      return translate(locale, key, params);
    }
    // Validator messages are prefixed with a package file or item path.
    const separator = line.indexOf(": ");
    if (separator > 0 && separator < line.length - 2) {
      const prefix = line.slice(0, separator);
      if (/^[\w./ -]+$/.test(prefix)) {
        const rest = one(line.slice(separator + 2));
        return prefix + "： " + rest;
      }
    }
    if (/^[\u3400-\u9fff]/u.test(line)) return line;
    if (/^(?:Unexpected token|Unexpected end of JSON|Expected property name|Expected double-quoted|No number after minus|Unterminated string|Bad control character|Bad escaped character|Unexpected non-whitespace)/.test(line)) {
      return translate(locale, "Invalid JSON or file format.") + " " + translate(locale, "Technical details: {detail}", { detail: line });
    }
    if (/^ENOENT:/.test(line)) return translate(locale, "File is missing.") + " " + translate(locale, "Technical details: {detail}", { detail: line });
    return translate(locale, "Technical details: {detail}", { detail: line });
  }
  return message.split("\n").map(one).join("\n");
}
