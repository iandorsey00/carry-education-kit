import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createBuilder } from "../builder/server.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const screenshots = path.join(root, "docs/portfolio/screenshots");
const checkOnly = process.argv.includes("--check-only");
const temporary = await mkdtemp(path.join(os.tmpdir(), "carry-portfolio-"));
const server = createBuilder(temporary);
let browser;

// These scenes intentionally use only the repository's fictional meeting
// fixture and a synthetic draft. No user files or production data are loaded.
const fixturePaths = ["course.json", "questions.json", "reading/procedure.md", "reading/reference.md", "sources/transcript.json"];
const example = path.join(root, "examples/meeting");
const files = await Promise.all(fixturePaths.map(async name => ({
  path: name, text: await readFile(path.join(example, name), "utf8")
})));
const course = JSON.parse(files[0].text);
course.completion = {
  takeaways: [
    "Collect the serial number and a description of the fault before forwarding the request.",
    "Escalate reported liquid damage to the supervisor and wait for shipment approval.",
    "Look up current packing specifications instead of memorizing changing dimensions."
  ],
  shareEditablePackage: true
};
files[0].text = JSON.stringify(course, null, 2);
const meetingProject = { format: "carry-package-files/1", files };
const transcript = JSON.parse(files.find(file => file.path === "sources/transcript.json").text);
const draft = {
  format: "carry-course-draft/1", id: "demo-intake", revision: 1,
  title: "Service intake essentials", language: "en", license: "MIT",
  completionTakeaways: "Collect required details.\nEscalate exceptions before approval.",
  lessons: [
    { id: "intake", title: "Collect the details", cards: [
      { id: "read", title: "Before forwarding a request", blocks: [{ id: "reading", type: "markdown",
        body: "Collect the serial number and a clear description of the fault before forwarding a service request." }] },
      { id: "check", title: "Quick check: Intake", blocks: [{ id: "details", type: "questions",
        kind: "single-choice", revision: 1, mode: "knowledge-check", label: "Choose one answer",
        prompt: "What should the coordinator collect before forwarding a request?", explanationCard: "read",
        options: [
          { id: "complete", label: "Serial number and fault description", correct: true },
          { id: "name", label: "Customer name only", correct: false },
          { id: "date", label: "Purchase date only", correct: false }
        ],
        hint: "Think about identifying the unit and understanding the problem.",
        feedback: "Complete the intake details first so the repair team can act." }] }
    ] },
    { id: "exceptions", title: "Handle exceptions", cards: [
      { id: "approval", title: "When to escalate", blocks: [{ id: "escalation", type: "markdown",
        body: "Flag reported liquid damage for supervisor review before promising shipment approval." }] }
    ] }
  ]
};
function upload(name, data) {
  return { name, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) };
}
function watch(page) {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  return () => assert.deepEqual(errors, []);
}
async function status(page, fragment) {
  await page.waitForFunction(text => document.querySelector("#status")?.textContent.includes(text), fragment);
}
async function preview(page, action) {
  const link = page.locator("#preview-link");
  const previous = await link.getAttribute("href");
  await page.locator(`#${action}`).click();
  await page.waitForFunction(old => {
    const element = document.querySelector("#preview-link");
    return !element.hidden && element.getAttribute("href") !== old;
  }, previous);
  return link.getAttribute("href");
}
async function jump(page, id) {
  await page.evaluate(value => { location.hash = value; }, id);
  await page.locator(`#${id}`).waitFor({ state: "visible" });
}
async function capture(page, name, scrollTop = true) {
  if (checkOnly) return;
  await page.evaluate(async top => {
    await document.fonts.ready;
    document.activeElement?.blur();
    if (top) window.scrollTo(0, 0);
  }, scrollTop);
  await page.screenshot({ path: path.join(screenshots, name), animations: "disabled", caret: "hide" });
}
const contextOptions = (width = 1440, height = 1000) => ({
  viewport: { width, height }, deviceScaleFactor: 2, colorScheme: "light",
  locale: "en-US", timezoneId: "UTC", reducedMotion: "reduce", acceptDownloads: true
});

try {
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  if (!checkOnly) await mkdir(screenshots, { recursive: true });
  browser = await chromium.launch({ executablePath: process.env.PORTFOLIO_CHROMIUM_EXECUTABLE || undefined });
  const builder = await browser.newContext(contextOptions());
  const page = await builder.newPage();
  const verifyBuilder = watch(page);
  page.on("dialog", dialog => dialog.accept());

  await page.goto(origin);
  await page.locator("#draft-file").setInputFiles(upload("builder-draft.json", draft));
  await status(page, "Draft opened.");
  await page.locator(".card-link").filter({ hasText: "Quick check: Intake" }).click();
  await page.setViewportSize({ width: 1440, height: 1150 });
  await capture(page, "01-course-builder.png");
  await page.locator("#course-settings summary").click();
  await page.getByRole("checkbox", { name: "Allow learners to download an editable course copy" }).check();
  const visualPreview = await preview(page, "preview-review");
  const visualQA = await builder.newPage();
  const verifyVisual = watch(visualQA);
  await visualQA.goto(origin + visualPreview);
  await visualQA.locator("#review-run").click();
  assert.match(await visualQA.locator("#qa-status").innerText(), /0 failed/);
  await visualQA.locator("#review-card").selectOption("course-complete");
  await visualQA.locator("#download-editable-course").waitFor({ state: "visible" });
  verifyVisual(); await visualQA.close();

  await page.goto(origin + "/learn");
  await page.locator("#title").fill(course.title);
  await page.locator("#language").fill("en");
  await page.locator("#goals").fill(course.goals);
  await page.locator("#transcript").fill(transcript.segments.map(segment => segment.text).join("\n\n"));
  await page.locator("#prepare").click();
  await status(page, "Starter prepared.");
  await page.locator("#transcript").evaluate(element => { element.scrollTop = 0; });
  await page.setViewportSize({ width: 1440, height: 1120 });
  await capture(page, "02-learn-from-a-source.png");

  // Import the completed fictional example; the preparation starter itself
  // deliberately does not fabricate teaching content.
  await page.locator("#package").setInputFiles(upload("package-files.json", meetingProject));
  await status(page, "Package opened.");
  assert.equal(await page.locator("#share-editable-package").isChecked(), true);
  const learnerURL = await preview(page, "preview");
  const learnerContext = await browser.newContext(contextOptions(1080, 1250));
  const learner = await learnerContext.newPage();
  const verifyLearner = watch(learner);
  await learner.goto(origin + learnerURL);
  await learnerContext.setOffline(true);
  assert.equal(await learner.locator("#author-review").count(), 0);
  await learner.locator("#card-procedure").waitFor({ state: "visible" });
  await learner.locator("#card-procedure .citations a").first().click();
  assert.equal(await learner.locator("#card-procedure .references").getAttribute("open"), "");
  // Leave the reading and the evidence drawer visible in the screenshot.
  await capture(learner, "03-source-linked-reader.png");

  await jump(learner, "card-recall");
  await learner.locator(".question:visible textarea").fill("Collect the serial number and a description of the fault.");
  await learner.locator(".question:visible").getByRole("button", { name: "Check", exact: true }).click();
  await learner.getByRole("button", { name: "I explained the key points" }).click();
  await jump(learner, "card-reference");
  await learner.getByRole("link", { name: "Finish course" }).click();
  await learner.locator("#course-complete").waitFor({ state: "visible" });
  assert.match(await learner.locator("#completion-practice-status").innerText(), /1 of 2/);
  assert.match(await learner.locator("#completion-results").innerText(), /Self-assessed explanation: 1/);
  await learner.setViewportSize({ width: 1080, height: 1550 });
  await capture(learner, "05-course-complete.png");

  const [practiceDownload] = await Promise.all([
    learner.waitForEvent("download"), learner.locator("#completion-save-progress").click()
  ]);
  const practiceBuffer = await readFile(await practiceDownload.path());
  await learner.getByRole("link", { name: "Revisit practice questions" }).click();
  await learner.locator("#clear-progress").click();
  assert.match(await learner.locator("#completion-practice-status").textContent(), /0 of 2/);
  await learner.locator("#open-progress").setInputFiles({
    name: "practice.json", mimeType: "application/json", buffer: practiceBuffer
  });
  await learner.waitForFunction(() => document.querySelector("#progress-status").textContent.includes("Practice record opened"));
  assert.match(await learner.locator("#completion-practice-status").textContent(), /1 of 2/);
  await jump(learner, "course-complete");
  await learner.setViewportSize({ width: 390, height: 844 });
  await learner.emulateMedia({ colorScheme: "dark" });
  assert.equal(await learner.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

  const [download] = await Promise.all([
    learner.waitForEvent("download"), learner.getByRole("button", { name: "Download editable course (JSON)" }).click()
  ]);
  const downloadBuffer = await readFile(await download.path());
  const downloaded = JSON.parse(downloadBuffer.toString("utf8"));
  assert.equal(downloaded.format, "carry-package-files/1");
  assert.ok(!downloaded.files.some(file => file.path === "sources/transcript.json"));
  assert.ok(!downloadBuffer.toString("utf8").includes("Mira: Starting Monday"));
  verifyLearner();
  await learnerContext.close();

  const authorURL = await preview(page, "preview-review");
  const authorContext = await browser.newContext(contextOptions(1080, 1550));
  const author = await authorContext.newPage();
  const verifyAuthor = watch(author);
  await author.goto(origin + authorURL);
  await authorContext.setOffline(true);
  await author.locator("#review-card").selectOption("card-recall");
  await author.locator("#card-recall").waitFor({ state: "visible" });
  await author.locator("#review-answers").click();
  await author.locator("#review-run").click();
  assert.match(await author.locator("#qa-status").innerText(), /0 failed/);
  assert.equal(await author.locator("#save-progress").count(), 0);
  await capture(author, "04-author-review.png");
  await author.locator("#review-view").click();
  assert.equal(await author.locator(".card:visible").count(), 5);
  verifyAuthor();
  await authorContext.close();

  // Confirm the actual downloaded JSON can be imported and previewed again.
  await page.locator("#package").setInputFiles({ name: "learner-editable.json", mimeType: "application/json", buffer: downloadBuffer });
  await status(page, "Package opened.");
  assert.equal(await page.locator("#share-editable-package").isChecked(), false);
  const reopenedURL = await preview(page, "preview-review");
  const reopened = await builder.newPage();
  await reopened.goto(origin + reopenedURL);
  await reopened.locator("#review-run").click();
  assert.match(await reopened.locator("#qa-status").innerText(), /0 failed/);
  assert.equal(await reopened.locator("#download-editable-course").count(), 0);
  verifyBuilder();
  await builder.close();
  console.log(checkOnly ? "Browser checks passed." : `Captured five fictional-example screenshots in ${path.relative(root, screenshots)}; browser checks passed.`);
} finally {
  await browser?.close();
  if (server.listening) await new Promise(resolve => server.close(resolve));
  await rm(temporary, { recursive: true, force: true });
}
