import { t, errorText } from "../i18n/cli.mjs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { renderCourse } from "./render.mjs";

const [, , directory, destination, ...extra] = process.argv;
const authorReview = extra.length === 1 && extra[0] === "--author-review";

if (!directory || !destination || (extra.length && !authorReview) || path.extname(destination) !== ".html") {
  console.error(t("Usage: npm run read -- <course directory> <output.html> [--author-review]"));
  process.exitCode = 2;
} else {
  try {
    const page = await renderCourse(directory, { authorReview });
    await writeFile(destination, page, { flag: "wx" });
    console.log(t("Open this file in your browser: {file}", { file: path.resolve(destination) }));
  } catch (error) {
    console.error(errorText(error.code === "EEXIST" ? "Output already exists. Choose a new filename." : error.message));
    process.exitCode = 1;
  }
}
