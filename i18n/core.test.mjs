import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { messages } from "./messages.mjs";
import { supportedLocale, translator } from "./core.mjs";
import { diagnostic } from "./diagnostics.mjs";
import { renderCourse } from "../reader/render.mjs";
import { prepareLearning } from "../toolkit/compile.mjs";

test("normalizes Simplified Chinese tags and falls back to English for unsupported locales", () => {
  for (const tag of ["zh", "zh-CN", "zh-Hans", "zh-Hans-CN", "zh-Hans-TW", "zh-SG", "ZH_cn"]) {
    assert.equal(supportedLocale(tag), "zh-CN");
  }
  for (const tag of ["en-US", "fr", "zh-Hant", "zh-Hant-CN", "zh-TW", "zh-HK", "zh-MO", undefined]) {
    assert.equal(supportedLocale(tag), "en");
  }
});

test("the translation catalog preserves parameter names and never interpolates authored content twice", () => {
  const placeholders = value => [...value.matchAll(/\{([A-Za-z][A-Za-z0-9]*)\}/g)].map(match => match[1]).sort();
  for (const [key, value] of Object.entries(messages)) {
    assert.ok(value.length, key);
    assert.deepEqual(placeholders(value), placeholders(key), key);
  }
  const t = translator("zh-CN");
  assert.equal(t("Back to {label}", { label: ["objective {n}", { n: 2 }] }), "返回目标 2");
  assert.equal(t("Add card to {title}", { title: "Next {title}" }), "向「Next {title}」添加卡片");
  assert.equal(translator("en")("Check"), "Check");
});

test("file and schema validation diagnostics are localized without changing machine paths", () => {
  assert.equal(diagnostic("zh-CN", "course.json/title: must NOT have fewer than 1 characters"), "course.json/title： 不得少于 1 个字符");
  assert.equal(diagnostic("zh-CN", 'Unknown source segment "meeting/segment-3".'), "未知来源片段「meeting/segment-3」。");
  assert.equal(diagnostic("zh-CN", "Choose a supported image file."), "请选择受支持的图片文件。");
  assert.equal(diagnostic("zh-CN", "course.json: must have required property: title"), "course.json： 缺少必填属性：title");
  assert.equal(diagnostic("en", "course.json: File is missing."), "course.json: File is missing.");
});

test("Chinese starter and generation request preserve the original source while localizing generated teaching scaffolding", () => {
  const source = "原始资料。\n\nOriginal text.";
  const { project, prompt } = prepareLearning({ text: source, title: "学习", goals: "了解规则", language: "zh-Hans" });
  const manifest = JSON.parse(project.files.find(file => file.path === "course.json").text);
  assert.equal(manifest.language, "zh-Hans");
  assert.match(manifest.license, /私密/);
  assert.equal(manifest.lessons[0].cards[0].title, "准备学习材料");
  const transcript = JSON.parse(project.files.find(file => file.path === "sources/transcript.json").text);
  assert.equal(transcript.segments.map(segment => segment.text).join("\n\n"), source);
  assert.match(prompt, /保留原始来源的语言/);
  assert.match(prompt, /education-bank\/0.2/);
  assert.match(prompt, /Original text\./);
});

test("the Chinese example exports both localized views, keeps exact evidence and localizes the learner copy", async () => {
  const fixture = new URL("../examples/library-zh-CN/", import.meta.url);
  const [learner, qa] = await Promise.all([renderCourse(fixture), renderCourse(fixture, { authorReview: true })]);
  const visibleMarkup = html => html.split("<script>")[0];
  assert.match(visibleMarkup(learner), /<html lang="zh-CN">/);
  assert.match(visibleMarkup(learner), />检查答案<\/span>/);
  assert.match(visibleMarkup(learner), />课程已完成<\/span>/);
  assert.match(visibleMarkup(learner), />下载可编辑课程（JSON）<\/span>/);
  assert.match(visibleMarkup(learner), /<blockquote>预约研讨室时，请填写预约人姓名、使用时间和人数。<\/blockquote>/);
  assert.match(visibleMarkup(qa), />运行全部检查<\/span>/);
  assert.match(visibleMarkup(qa), /<title[^>]*>图书馆研讨室使用指南 · 作者审核<\/title>/);
  assert.equal(learner.match(/data-signature="([^"]+)"/)[1], qa.match(/data-signature="([^"]+)"/)[1]);
  const payload = JSON.parse(learner.match(/<script type="application\/json" id="editable-course-package">([\s\S]*?)<\/script>/)[1]);
  const manifest = JSON.parse(payload.files.find(file => file.path === "course.json").text);
  assert.match(manifest.sources[0].title, /（选定摘录）$/);
  assert.equal(manifest.language, "zh-CN");
  assert.equal(manifest.completion.shareEditablePackage, undefined);
  assert.ok(!payload.files.some(file => file.path === "sources/transcript.json"));
  const original = JSON.parse(await readFile(new URL("course.json", fixture), "utf8"));
  assert.deepEqual(manifest.completion.takeaways, original.completion.takeaways);
});

test("all literal UI translation calls reference a reviewed catalog entry", async () => {
  const paths = [
    "../builder/builder.js", "../builder/learn.js", "../builder/server.mjs", "../reader/render.mjs",
    "../reader/interaction.js", "../reader/author-review.js", "../reader/guided-addition.mjs",
    "../reader/export.mjs", "../toolkit/compile.mjs", "../toolkit/validate.mjs", "../toolkit/prepare.mjs"
  ];
  for (const path of paths) {
    const code = await readFile(new URL(path, import.meta.url), "utf8");
    for (const match of code.matchAll(/\b(?:t|ui|marker)\(("(?:[^"\\]|\\.)*")/g)) {
      const key = JSON.parse(match[1]);
      assert.ok(Object.hasOwn(messages, key), `${path}: missing Chinese UI message ${key}`);
    }
  }
});

test("all static builder UI text and accessible labels have catalog entries", async () => {
  for (const path of ["../builder/index.html", "../builder/learn.html"]) {
    const html = await readFile(new URL(path, import.meta.url), "utf8");
    const text = [...html.matchAll(/>([^<>]+)</g)].map(match => match[1].trim()).filter(Boolean);
    const attributes = [...html.matchAll(/\b(?:aria-label|placeholder|title)="([^"]+)"/g)].map(match => match[1]);
    for (const key of [...text, ...attributes]) {
      if (["English", "简体中文"].includes(key)) continue; // Language autonyms stay in their own language.
      assert.ok(Object.hasOwn(messages, key), `${path}: missing Chinese static UI message ${key}`);
    }
  }
});
