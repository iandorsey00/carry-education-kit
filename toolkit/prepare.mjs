import { t, errorText } from "../i18n/cli.mjs";
import { readFile, mkdir, rm, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import path from "node:path";
import { prepareLearning } from "./compile.mjs";
import { writePackageFiles } from "./files.mjs";

let destination;
let created = false;
try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    goals: { type: "string" }, title: { type: "string" }, language: { type: "string", default: "en" }
  } });
  if (positionals.length !== 2) throw new Error('Usage: npm run learn:prepare -- <transcript.txt|md|vtt|srt> <new-directory> --title "Title" --goals "What to learn" [--language zh-CN]');
  const [input, output] = positionals;
  const { project, prompt } = prepareLearning({ text: await readFile(input, "utf8"), ...values });
  destination = path.resolve(output);
  await mkdir(destination);
  created = true;
  await mkdir(path.join(destination, "course"));
  await writePackageFiles(path.join(destination, "course"), project);
  await writeFile(path.join(destination, "package-files.json"), JSON.stringify(project, null, 2), { flag: "wx" });
  await writeFile(path.join(destination, "generation-request.txt"), prompt, { flag: "wx" });
  console.log(t("Prepared {destination}. Review the generation request before giving it to an approved AI assistant. It contains your transcript and goals.", { destination }));
} catch (error) {
  if (created) await rm(destination, { recursive: true, force: true });
  console.error(errorText(error.message));
  process.exitCode = 1;
}
