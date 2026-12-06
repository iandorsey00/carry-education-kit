import { supportedLocale, translator } from "./core.mjs";
import { diagnostic } from "./diagnostics.mjs";

const locale = supportedLocale(process.env.CARRY_UI_LANGUAGE ?? Intl.DateTimeFormat().resolvedOptions().locale);
export const t = translator(locale);
export const errorText = message => diagnostic(locale, message);
