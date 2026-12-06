import { t, errorText } from "../i18n/cli.mjs";
import { validatePackage } from "./package.mjs";

const [, , directory, ...extra] = process.argv;

if (!directory || extra.length) {
  console.error(t("Usage: node toolkit/validate.mjs <course directory>"));
  process.exitCode = 2;
} else {
  const result = await validatePackage(directory);
  if (!result.valid) {
    for (const issue of result.issues) console.error(errorText(issue));
    process.exitCode = 1;
  } else {
    console.log(t("Valid {format} package: {title}", result.course));
  }
}
