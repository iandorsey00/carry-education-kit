import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { parse } from "yaml";
import { renderCourse } from "../reader/render.mjs";
import { writeProject } from "./course.mjs";

const image = await readFile(new URL("../examples/assets/addition-grid.png", import.meta.url));

function draft(blocks) {
  return {
    format: "carry-course-draft/1",
    id: "preview-course",
    title: "Practice",
    revision: 1,
    language: "zh-CN",
    license: "MIT",
    lessons: [{
      id: "first-lesson",
      title: "Basics",
      cards: [
        { id: "reading-card", title: "读一读", blocks: [{ id: "reading", type: "markdown", body: "### 从个位加起" }] },
        { id: "question-card", title: "Check", blocks }
      ]
    }]
  };
}

async function temporary(t) {
  const folder = await mkdtemp(path.join(os.tmpdir(), "course-builder-test-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

test("exports ordered source, attached media, and a question bank through the reader", async t => {
  const folder = await temporary(t);
  const project = draft([
    { id: "diagram", type: "media", kind: "image", description: "Digit grid", file: { name: "original.PNG", base64: image.toString("base64") } },
    {
      id: "ones", type: "questions", kind: "multiple-selection", revision: 1, label: "Choose all that apply",
      mode: "knowledge-check", shuffleOptions: true, prompt: "Which are digits?", explanationCard: "reading-card",
      options: [
        { id: "one", label: "1", correct: true },
        { id: "two", label: "2", correct: true },
        { id: "ten", label: "10", correct: false }
      ]
    },
    {
      id: "sum", type: "questions", kind: "exact-text", revision: 1, mode: "practice",
      label: "Sum", prompt: "What is 6 + 7?", normalization: "trim", accepted: "13\n"
    }
  ]);
  const course = await writeProject(folder, project);
  const [media, first, second] = course.lessons[0].cards[1].blocks;
  assert.equal(media.src, "assets/diagram.png");
  assert.deepEqual(first.items, ["ones"]);
  assert.deepEqual(second.items, ["sum"]);
  const bank = parse(await readFile(path.join(folder, "questions.yaml"), "utf8"));
  assert.deepEqual(bank.items[0].parts[0].correct, ["one", "two"]);
  assert.deepEqual(bank.items[1].parts[0].accepted, ["13"]);
  const html = await renderCourse(folder);
  assert.match(html, /<html lang="zh-CN">/);
  assert.match(html, /<img src="data:image\/png;base64,/);
  assert.match(html, /href="#card-reading-card"><span[^>]*>查看讲解<\/span>/);
});

test("rejects an unsafe source identifier before writing anything", async t => {
  const folder = await temporary(t);
  const project = draft([{ id: "../elsewhere", type: "markdown", body: "Content" }]);
  await assert.rejects(writeProject(folder, project), /Use IDs/);
  await assert.rejects(readFile(path.join(folder, "course.json")), { code: "ENOENT" });
});

test("reports invalid choice scoring through the package validator", async t => {
  const folder = await temporary(t);
  const project = draft([{
    id: "choice", type: "questions", kind: "single-choice", revision: 1, mode: "practice",
    label: "Answer", prompt: "Choose a value",
    options: [{ id: "one", label: "1" }, { id: "two", label: "2" }]
  }]);
  await assert.rejects(writeProject(folder, project), /correct.*fewer than 1/);
});

test("authored completion takeaways opt a visual draft into profile 0.2 with a matching question bank", async t => {
  const folder = await temporary(t);
  const project = draft([{
    id: "choice", type: "questions", kind: "single-choice", revision: 1, mode: "practice",
    label: "Answer", prompt: "Choose one", options: [{ id: "one", label: "1", correct: true }, { id: "two", label: "2" }]
  }]);
  project.completionTakeaways = "  Remember the steps.\n\nCheck your work.\nRemember the steps. ";
  const course = await writeProject(folder, project);
  assert.equal(course.format, "education-course/0.2");
  assert.deepEqual(course.completion.takeaways, ["Remember the steps.", "Check your work."]);
  const bank = parse(await readFile(path.join(folder, "questions.yaml"), "utf8"));
  assert.equal(bank.format, "education-bank/0.2");
  assert.match(await renderCourse(folder), /<li>Remember the steps\.<\/li>/);
});

test("visual builder opts into an editable learner copy explicitly, including when there are no takeaways", async t => {
  const folder = await temporary(t);
  const project = draft([{ id: "text", type: "markdown", body: "Study the example." }]);
  project.shareEditablePackage = true;
  const course = await writeProject(folder, project);
  assert.equal(course.format, "education-course/0.2");
  assert.deepEqual(course.completion, { shareEditablePackage: true });
  assert.match(await renderCourse(folder), /id="download-editable-course"/);
});
