import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { stringify } from "yaml";
import { validatePackage } from "../toolkit/package.mjs";

const idPattern = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
const mediaTypes = {
  image: [".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif"],
  pdf: [".pdf"],
  audio: [".mp3", ".ogg", ".wav", ".m4a"],
  video: [".mp4", ".webm"]
};

function id(value) {
  if (typeof value !== "string" || value.length > 80 || !idPattern.test(value)) {
    throw new Error("Use IDs that start with a lowercase letter and contain only lowercase letters, digits, and separating hyphens or periods.");
  }
  return value;
}

function requireList(value, message) {
  if (!Array.isArray(value) || value.length === 0) throw new Error(message);
  return value;
}

export async function writeProject(directory, project) {
  if (project?.format !== "carry-course-draft/1") throw new Error("Choose a Carry Course Builder draft.");
  const sources = new Map();
  const items = [];
  let mediaBytes = 0;

  function put(name, data) {
    if (sources.has(name)) throw new Error(`Duplicate source path: ${name}.`);
    sources.set(name, data);
    return name;
  }

  function asset(blockId, assetFile, extensions, label) {
    const extension = path.extname(String(assetFile?.name || "")).toLowerCase();
    if (!extensions?.includes(extension) || typeof assetFile?.base64 !== "string") {
      throw new Error(`Choose a supported ${label} file.`);
    }
    const data = Buffer.from(assetFile.base64, "base64");
    if (!data.length || data.toString("base64") !== assetFile.base64) {
      throw new Error(`The ${label} file is empty or invalid. Attach it again.`);
    }
    mediaBytes += data.length;
    if (mediaBytes > 32 * 1024 * 1024) throw new Error("The course can embed up to 32 MiB of media.");
    return put(`assets/${blockId}${extension}`, data);
  }

  function buildBlock(block, cardTitle) {
    const blockId = id(block.id);
    switch (block.type) {
      case "markdown":
        return { type: "markdown", src: put(`reading/${blockId}.md`, String(block.body || "")) };
      case "media": {
        const { kind, description } = block;
        const src = asset(blockId, block.file, mediaTypes[kind], kind);
        const media = { type: "media", kind, description, src };
        if (kind === "audio" || kind === "video") {
          if (!block.transcript?.trim()) throw new Error(`Write a transcript for the ${kind} on “${cardTitle}”.`);
          media.transcript = put(`reading/${blockId}-transcript.md`, block.transcript);
        }
        if (kind === "video") media.captions = asset(blockId, block.captions, [".vtt"], "WebVTT caption");
        return media;
      }
      case "questions": {
        if (items.some(item => item.id === blockId)) throw new Error(`Duplicate question ID: ${blockId}.`);
        const part = {
          id: "answer",
          label: block.label,
          kind: block.kind,
          ...(block.hint ? { hint: block.hint } : {}),
          ...(block.feedback ? { feedback: block.feedback } : {})
        };
        if (block.kind === "exact-text") {
          part.normalization = block.normalization;
          part.accepted = String(block.accepted || "").split(/\r?\n/).map(value => value.trim()).filter(Boolean);
        } else {
          part.options = requireList(block.options, "Add answer choices.").map(({ id: optionId, label }) =>
            ({ id: id(optionId), label })
          );
          part.correct = block.options.filter(option => option.correct).map(option => option.id);
        }
        items.push({
          id: blockId,
          revision: block.revision,
          prompt: block.prompt,
          ...(block.explanationCard ? { explanationCard: block.explanationCard } : {}),
          parts: [part]
        });
        return {
          type: "questions",
          bank: "course-questions",
          items: [blockId],
          mode: block.mode,
          ...(block.shuffleOptions && block.kind !== "exact-text" ? { shuffleOptions: true } : {})
        };
      }
      default:
        throw new Error(`Remove the unsupported block on “${cardTitle}”.`);
    }
  }

  const takeaways = typeof project.completionTakeaways === "string"
    ? [...new Set(project.completionTakeaways.split(/\r?\n/).map(line => line.trim()).filter(Boolean))] : [];
  const shareEditablePackage = project.shareEditablePackage === true;
  const profile = takeaways.length || shareEditablePackage ? "0.2" : "0.1";
  const course = {
    format: `education-course/${profile}`,
    id: id(project.id),
    revision: project.revision,
    title: project.title,
    language: project.language,
    license: project.license,
    ...(takeaways.length || shareEditablePackage ? { completion: {
      ...(takeaways.length ? { takeaways } : {}), ...(shareEditablePackage ? { shareEditablePackage: true } : {})
    } } : {}),
    lessons: requireList(project.lessons, "Add at least one lesson.").map(lesson => ({
      id: id(lesson.id),
      title: lesson.title,
      cards: requireList(lesson.cards, `Add a card to “${lesson.title}”.`).map(card => ({
        id: id(card.id),
        title: card.title,
        blocks: requireList(card.blocks, `Add content to “${card.title}”.`).map(block => buildBlock(block, card.title))
      }))
    }))
  };
  if (items.length) {
    course.banks = ["questions.yaml"];
    put("questions.yaml", stringify({ format: `education-bank/${profile}`, id: "course-questions", items }));
  }
  put("course.json", JSON.stringify(course, null, 2) + "\n");
  for (const [name, data] of sources) {
    if (name.endsWith(".md") && Buffer.byteLength(data) > 1024 * 1024) {
      throw new Error(`${name} exceeds the 1 MiB Markdown limit.`);
    }
    const file = path.join(directory, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data, { flag: "wx" });
  }
  const { valid, issues } = await validatePackage(directory);
  if (!valid) throw new Error(issues.join("\n"));
  return course;
}
