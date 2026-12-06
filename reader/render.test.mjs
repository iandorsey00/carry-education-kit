import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { renderCourse } from "./render.mjs";

const example = name => new URL(`../examples/${name}/`, import.meta.url);

test("exports each pilot using its portable course data", async () => {
  const [astronomy, recall, guidedMath] = await Promise.all(
    ["astronomy", "recall", "guided-math"].map(render => renderCourse(example(render)))
  );
  assert.match(astronomy, /<audio src="data:audio\/mpeg;base64,/);
  assert.match(astronomy, /<summary><span data-ui="[^"]+" lang="en">Transcript<\/span><\/summary>/);
  assert.match(astronomy, /href="#card-viewpoint"><span[^>]*>Review explanation<\/span>/);
  assert.match(recall, /data-accepted="\[&quot;horse&quot;\]"/);
  assert.match(guidedMath, /href="#reading-0-1">Read the worked example/);
  assert.match(guidedMath, /<h3>Worked example<\/h3>/);
  assert.match(guidedMath, /class="addition" data-top="486" data-bottom="257"/);
  for (const html of [astronomy, recall, guidedMath]) {
    assert.doesNotMatch(html, /<details class="references">|<sup class="citations">/);
  }
});

test("renders untrusted Markdown as data and limits local asset references", async t => {
  const directory = await mkdtemp(path.join(tmpdir(), "education-reader-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await cp(example("guided-math"), directory, { recursive: true });
  await writeFile(path.join(directory, "addition.md"), [
    '<script id="authored-script">throw Error()</script>',
    "",
    "![Remote picture](https://example.com/picture.png)",
    "",
    "[External page](https://example.com/)",
    "",
    "[Outside package](../../picture.png)"
  ].join("\n"));

  const page = await renderCourse(directory);
  assert.match(page, /&lt;script id=&quot;authored-script&quot;&gt;/);
  assert.match(page, /Content-Security-Policy.*script-src 'sha256-/);
  assert.match(page, /<span>Outside package<\/span>/);
  assert.match(page, /<a href="https:\/\/example\.com\/">External page<\/a>/);
  assert.match(page, /<p>Remote picture<\/p>/);
  assert.doesNotMatch(page, /<img[^>]*https:|<script id=/);
});

test("wraps authored Markdown tables for responsive scrolling, preserving table semantics and alignment", async t => {
  const directory = await mkdtemp(path.join(tmpdir(), "education-reader-table-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await cp(example("guided-math"), directory, { recursive: true });
  await writeFile(path.join(directory, "addition.md"), [
    "Compare the values.",
    "",
    "| Category | Count |",
    "| --- | ---: |",
    "| A long description | 123 |",
    "| Other | 45 |",
    "",
    "Continue reading."
  ].join("\n"));
  const html = await renderCourse(directory);
  assert.match(html, /<div class="markdown-table" role="region" aria-label="Table" data-ui-aria-label="[^"]+" tabindex="0"><table>/);
  assert.match(html, /<th>Category<\/th>/);
  assert.match(html, /<th style="text-align:right">Count<\/th>/);
  assert.match(html, /<td style="text-align:right">123<\/td>/);
  assert.match(html, /<\/table>\s*<\/div>\s*<p>Continue reading.<\/p>/);
  assert.equal((html.match(/<div class="markdown-table"/g) ?? []).length, 1);
  assert.match(html, /class="addition" data-top="486" data-bottom="257"/);
});

test("rebases Markdown heading levels beneath the card title without making sections too deep", async t => {
  const directory = await mkdtemp(path.join(tmpdir(), "education-reader-headings-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await cp(example("guided-math"), directory, { recursive: true });
  await writeFile(path.join(directory, "addition.md"), [
    "# Regroup and add",
    "",
    "### First section",
    "",
    "Text.",
    "",
    "#### Subsection",
    "",
    "Text.",
    "",
    "###### Detail",
    "",
    "Text.",
    "",
    "### Second section"
  ].join("\n"));
  const html = await renderCourse(directory);
  assert.equal((html.match(/>Regroup and add<\/h[1-6]>/g) ?? []).length, 1);
  assert.match(html, /<h3>First section<\/h3>/);
  assert.match(html, /<h4>Subsection<\/h4>/);
  assert.match(html, /<h5>Detail<\/h5>/);
  assert.match(html, /<h3>Second section<\/h3>/);
});

test("Author Review is opt-in, includes review controls and a valid offline script, and excludes practice import/export", async () => {
  const [learner, author] = await Promise.all([
    renderCourse(example("meeting")),
    renderCourse(example("meeting"), { authorReview: true })
  ]);
  assert.doesNotMatch(learner, /id="author-review"|id="review-run"|class="qa-question-tools"/);
  assert.match(learner, /id="save-progress"/);
  assert.match(author, /data-mode="author-review"/);
  assert.match(author, /<title[^>]*>[^<]+ · Author Review<\/title>/);
  assert.match(author, /id="review-card"/);
  assert.match(author, /id="review-view"/);
  assert.match(author, /id="review-answers"/);
  assert.match(author, /id="review-run"/);
  assert.doesNotMatch(author, /id="(?:save|open|clear)-progress"/);
  assert.match(author, /form\.requestSubmit\(\)/);
  assert.equal(author.match(/data-signature="([^"]+)"/)[1], learner.match(/data-signature="([^"]+)"/)[1]);
  const script = author.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(script));
  const { createHash } = await import("node:crypto");
  assert.ok(author.includes(`script-src 'sha256-${createHash("sha256").update(script).digest("base64")}'`));
});

test("exports a completion screen with authored takeaways and mode-appropriate next steps", async t => {
  const directory = await mkdtemp(path.join(tmpdir(), "education-reader-complete-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await cp(example("meeting"), directory, { recursive: true });
  const manifest = path.join(directory, "course.json");
  const course = JSON.parse(await readFile(manifest, "utf8"));
  course.completion = { takeaways: ["Listen before deciding.", "Separate <current> features from requests."] };
  await writeFile(manifest, JSON.stringify(course));
  const learner = await renderCourse(directory);
  assert.match(learner, /href="#course-complete"><span[^>]*>Finish course<\/span>/);
  assert.match(learner, /id="course-complete"[\s\S]*?<h2 tabindex="-1"><span[^>]*>Course complete/);
  assert.match(learner, /<h3><span[^>]*>Key takeaways<\/span><\/h3>/);
  assert.match(learner, /<li>Separate &lt;current&gt; features from requests\.<\/li>/);
  assert.match(learner, /id="completion-practice-status"/);
  assert.match(learner, /href="#practice-review"><span[^>]*>Revisit practice questions<\/span>/);
  assert.match(learner, /id="completion-save-progress"/);
  const author = await renderCourse(directory, { authorReview: true });
  assert.match(author, /<option value="course-complete"[^>]*>Course complete<\/option>/);
  assert.match(author, /Practice results are disabled in Author Review/);
  assert.doesNotMatch(author, /id="completion-save-progress"|id="completion-practice-status"/);
  const legacy = await renderCourse(example("guided-math"));
  assert.match(legacy, /id="course-complete"/);
  assert.match(legacy, /Learning objectives to revisit/);
  assert.doesNotMatch(legacy, /id="completion-save-progress"/);
});
