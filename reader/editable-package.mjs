import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { packageFile } from "../toolkit/package.mjs";
import { decodeFiles } from "../toolkit/files.mjs";
import { supportedLocale } from "../i18n/core.mjs";

// Build an editable learner copy, not a dump of the author's working folder.
// Keep only rendered/explicitly referenced files, used questions, and visible
// source quotations. Registered transcript files are never copied verbatim.
export async function createEditablePackage(root, course, banks, transcripts, renderedPaths) {
  const copy = structuredClone(course);
  const chinese = supportedLocale(course.language) === "zh-CN";
  const suffix = chinese ? "（选定摘录）" : " (selected excerpts)";
  const paths = new Set(renderedPaths);
  const visibleObjectives = new Set();
  const usedItems = new Map();
  const excerpts = new Map();
  const includeEvidence = refs => {
    for (const ref of refs ?? []) {
      if (!excerpts.has(ref.source)) excerpts.set(ref.source, new Map());
      const segments = excerpts.get(ref.source);
      if (!segments.has(ref.segment)) segments.set(ref.segment, new Set());
      segments.get(ref.segment).add(ref.quote);
    }
  };

  for (const lesson of copy.lessons) {
    for (const card of lesson.cards) {
      for (const id of card.objectives ?? []) visibleObjectives.add(id);
      includeEvidence(card.evidence);
      for (const block of card.blocks) {
        for (const field of ["src", "transcript", "captions", "config", "fallback"]) {
          if (block[field]) paths.add(block[field]);
        }
        if (block.type === "questions") {
          if (!usedItems.has(block.bank)) usedItems.set(block.bank, new Set());
          for (const id of block.items) usedItems.get(block.bank).add(id);
        }
      }
    }
  }
  const retainedObjectives = new Set(visibleObjectives);
  // Question objectives are needed for the editable bank; recap objectives
  // are displayed when no authored takeaways are provided.
  if (!copy.completion.takeaways) {
    for (const objective of copy.objectives ?? []) {
      if (objective.priority !== "reference") retainedObjectives.add(objective.id);
    }
  }

  const rawTranscripts = new Set();
  const rawFileIdentities = new Set();
  async function fileIdentity(file) {
    const info = await stat(file, { bigint: true });
    // Some filesystems report inode zero. The resolved-path check still
    // applies there; otherwise compare the device and inode for hard links.
    return info.ino === 0n ? null : `${info.dev}:${info.ino}`;
  }
  for (const source of course.sources ?? []) {
    const { file } = await packageFile(root, source.src);
    rawTranscripts.add(file);
    const identity = await fileIdentity(file);
    if (identity) rawFileIdentities.add(identity);
  }
  // A registered transcript must not be copied via a second alias or used as
  // an ordinary attachment/config file in an editable download.
  const files = [];
  const reserved = new Set(["course.json", ...[...paths].map(name => name.split("/")[0].toLowerCase())]);
  let size = 0;
  const add = (entry, bytes) => {
    size += bytes;
    if (size > 40 * 1024 * 1024) throw new Error("Editable course copy exceeds the 40 MiB package limit.");
    files.push(entry);
  };
  const jsonFile = (name, data) => {
    const text = JSON.stringify(data, null, 2) + "\n";
    if (Buffer.byteLength(text) > 1024 * 1024) throw new Error(`Editable course file exceeds 1 MiB: ${name}`);
    add({ path: name, text }, Buffer.byteLength(text));
  };
  const uniquePath = stem => {
    let name = `${stem}.json`;
    let i = 2;
    while (reserved.has(name.toLowerCase())) name = `${stem}-${i++}.json`;
    reserved.add(name.toLowerCase());
    return name;
  };
  for (const relative of paths) {
    const { file, size: fileSize } = await packageFile(root, relative);
    if (rawTranscripts.has(file) || (rawFileIdentities.size && rawFileIdentities.has(await fileIdentity(file)))) {
      throw new Error("A registered source transcript is also referenced as a course file. Remove that reference before enabling an editable download.");
    }
    if (size + fileSize > 40 * 1024 * 1024) throw new Error("Editable course copy exceeds the 40 MiB package limit.");
    const bytes = await readFile(file);
    const text = bytes.toString("utf8");
    if (/\.(md|json|ya?ml|txt|vtt|srt)$/i.test(path.extname(relative)) && Buffer.from(text, "utf8").equals(bytes)) {
      add({ path: relative, text }, bytes.length);
    } else {
      add({ path: relative, base64: bytes.toString("base64") }, bytes.length);
    }
  }

  const bankPaths = [];
  for (const [bankId, ids] of usedItems) {
    const items = [...ids].map(id => banks.get(bankId).get(id));
    for (const item of items) {
      includeEvidence(item.evidence);
      for (const id of item.objectives ?? []) retainedObjectives.add(id);
    }
    const name = uniquePath(`editable-bank-${bankId.slice(0, 80)}`);
    jsonFile(name, { format: "education-bank/0.2", id: bankId, items });
    bankPaths.push(name);
  }
  if (bankPaths.length) copy.banks = bankPaths;
  else delete copy.banks;
  if (copy.objectives) {
    copy.objectives = copy.objectives.filter(objective => retainedObjectives.has(objective.id));
    for (const objective of copy.objectives) {
      if (visibleObjectives.has(objective.id)) includeEvidence(objective.evidence);
      else delete objective.evidence;
    }
  }

  const selectedSources = [];
  for (const source of copy.sources ?? []) {
    const cited = excerpts.get(source.id);
    if (!cited?.size) continue;
    const segments = [];
    for (const original of transcripts.get(source.id).values()) {
      const quotes = cited.get(original.id);
      if (!quotes?.size) continue;
      segments.push({ id: original.id, text: [...quotes].join("\n\n[…]\n\n"),
        ...(original.start == null ? {} : { start: original.start }),
        ...(original.end == null ? {} : { end: original.end }) });
    }
    const name = uniquePath(`editable-source-${source.id.slice(0, 80)}`);
    jsonFile(name, { format: "education-transcript/1", segments });
    selectedSources.push({ ...source, src: name,
      title: /(?: \(selected excerpts\)|（选定摘录）)$/.test(source.title) ? source.title : source.title + suffix });
  }
  if (selectedSources.length) copy.sources = selectedSources;
  else delete copy.sources;

  // A learner's adapted export should require its own explicit sharing opt-in.
  delete copy.completion.shareEditablePackage;
  if (!copy.completion.takeaways) delete copy.completion;
  jsonFile("course.json", copy);
  files.unshift(files.pop()); // Open the course manifest first in the package editor.
  const project = { format: "carry-package-files/1", files };
  decodeFiles(project);
  const json = JSON.stringify(project);
  if (Buffer.byteLength(json) > 48 * 1024 * 1024) throw new Error("Editable course download exceeds the 48 MiB import limit.");
  return json;
}
