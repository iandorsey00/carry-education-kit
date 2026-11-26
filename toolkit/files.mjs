import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { validatePackage } from "./package.mjs";

export function decodeFiles(project) {
  if (project?.format !== "carry-package-files/1" || !Array.isArray(project.files) || !project.files.length) {
    throw new Error("Open a package folder or a carry-package-files/1 JSON file.");
  }
  if (project.files.length > 1000) throw new Error("A package may contain up to 1000 files.");
  const files = new Map();
  let total = 0;
  for (const entry of project.files) {
    const name = entry?.path;
    if (typeof name !== "string" || name.split("/").some(segment =>
      !/^[\w.-][\w. -]*$/.test(segment) || segment === "." || segment === ".." || /[. ]$/.test(segment))) {
      throw new Error(`Invalid package path: ${String(name)}. Use relative filenames without traversal.`);
    }
    if (files.has(name.toLowerCase())) throw new Error(`Duplicate package path: ${name}.`);
    const text = typeof entry.text === "string";
    const base64 = typeof entry.base64 === "string";
    if (text === base64) throw new Error(`${name}: provide either text or base64.`);
    const bytes = Buffer.from(text ? entry.text : entry.base64, text ? "utf8" : "base64");
    if (base64 && bytes.toString("base64") !== entry.base64) throw new Error(`${name}: invalid base64.`);
    total += bytes.length;
    if (total > 40 * 1024 * 1024) throw new Error("The package exceeds 40 MiB.");
    files.set(name.toLowerCase(), { name, bytes });
  }
  if (!files.has("course.json")) throw new Error("The package needs course.json at its root.");
  return [...files.values()];
}

// Write to a fresh staging directory. Callers publish it only after validation succeeds.
export async function writePackageFiles(directory, project) {
  const entries = decodeFiles(project);
  for (const { name, bytes } of entries) {
    const file = path.join(directory, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes, { flag: "wx" });
  }
  const result = await validatePackage(directory);
  if (!result.valid) throw new Error(result.issues.join("\n"));
  return result.course;
}
