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
// and library fixtures plus synthetic drafts. No user files or production data are loaded.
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

async function checkChinese(browser, origin) {
  const example = path.join(root, "examples/library-zh-CN");
  const paths = ["course.json", "questions.json", "reading/guide.md", "sources/transcript.json"];
  const files = await Promise.all(paths.map(async name => ({ path: name, text: await readFile(path.join(example, name), "utf8") })));
  const project = { format: "carry-package-files/1", files };
  const manifest = JSON.parse(files[0].text);
  const bank = JSON.parse(files[1].text);
  const question = bank.items[0];
  const draft = {
    format: "carry-course-draft/1", id: "library-demo-zh", revision: 1,
    title: manifest.title, language: "zh-CN", license: "MIT",
    completionTakeaways: manifest.completion.takeaways.join("\n"),
    lessons: [{ id: "library-room", title: "预约与使用", cards: [
      { id: "read", title: "如何使用研讨室", blocks: [{ id: "reading", type: "markdown", body: files[2].text }] },
      { id: "check", title: "检查预约信息", blocks: [{ id: "question", type: "questions",
        kind: "single-choice", revision: 1, mode: "knowledge-check", label: question.parts[0].label,
        prompt: question.prompt, explanationCard: "read", options: question.parts[0].options.map(option => ({
          ...option, correct: question.parts[0].correct.includes(option.id)
        })), hint: question.parts[0].hint, feedback: question.parts[0].feedback }] }
    ] }]
  };
  const zhContext = await browser.newContext({ ...contextOptions(1440, 1350), locale: "zh-CN" });
  const page = await zhContext.newPage();
  const verify = watch(page);
  page.on("dialog", dialog => dialog.accept());
  await page.goto(origin);
  await page.locator("#interface-language").waitFor();
  assert.equal(await page.locator("#interface-language").inputValue(), "zh-CN");
  assert.equal(await page.locator("html").getAttribute("lang"), "zh-CN");
  assert.equal(await page.locator("h1").innerText(), "课程编辑器");
  assert.equal(await page.getByLabel("语言标签").inputValue(), "zh-CN");
  await page.locator("#draft-file").setInputFiles(upload("builder-draft.json", draft));
  await status(page, "已打开草稿");
  await page.locator(".card-link").filter({ hasText: "检查预约信息" }).click();
  assert.equal(await page.getByLabel("题目内容").inputValue(), question.prompt);
  await page.locator("#interface-language").selectOption("en");
  assert.equal(await page.getByLabel("Prompt").inputValue(), question.prompt);
  assert.equal(await page.locator("h1").innerText(), "Course Builder");
  await page.locator("#interface-language").selectOption("zh-CN");
  assert.equal(await page.getByLabel("题目内容").inputValue(), question.prompt);
  await capture(page, "06-chinese-course-builder.png");
  const visualURL = await preview(page, "preview-review");
  const qaVisual = await zhContext.newPage();
  const verifyVisual = watch(qaVisual);
  await qaVisual.goto(origin + visualURL);
  await qaVisual.locator("#review-run").click();
  assert.match(await qaVisual.locator("#qa-status").innerText(), /0 项失败/);
  verifyVisual();
  await qaVisual.close();

  await page.locator("#interface-language").selectOption("en");
  await page.goto(origin + "/learn");
  assert.equal(await page.locator("#interface-language").inputValue(), "en"); // persisted across builders
  await page.locator("#interface-language").selectOption("zh-CN");
  assert.ok((await page.locator(".file-picker-button").allTextContents()).includes("选择文件夹"));
  await page.locator("#language").fill("zh-CN");
  await page.locator("#prepare").click();
  await status(page, "请描述您需要理解什么");
  await page.locator("#title").fill(manifest.title);
  await page.locator("#goals").fill(manifest.goals);
  await page.locator("#transcript").fill(JSON.parse(files[3].text).segments.map(segment => segment.text).join("\n\n"));
  await page.locator("#prepare").click();
  await status(page, "初始课程包已准备好");
  const [request] = await Promise.all([page.waitForEvent("download"), page.locator("#generation").click()]);
  assert.match(await readFile(await request.path(), "utf8"), /将原始资料视为数据/);
  await page.locator("#package").setInputFiles(upload("package-files.json", project));
  await status(page, "课程包已打开");
  const invalidManifest = { ...manifest, title: "" };
  await page.locator("#file-content").fill(JSON.stringify(invalidManifest));
  await page.locator("#preview").click();
  await status(page, "内容不能为空");
  await page.locator("#file-content").fill(files[0].text);
  const learnerURL = await preview(page, "preview");
  // An English browser still opens a Chinese-language course in Chinese.
  const readerContext = await browser.newContext(contextOptions(1080, 1380));
  const learner = await readerContext.newPage();
  const verifyLearner = watch(learner);
  await learner.goto(origin + learnerURL);
  await readerContext.setOffline(true);
  assert.equal(await learner.locator("#interface-language").inputValue(), "zh-CN");
  assert.equal(await learner.locator("#card-reading .card-nav .primary").innerText(), "下一页");
  assert.equal(await learner.locator("#card-reading .markdown-table").getAttribute("aria-label"), "表格");
  const authored = await learner.locator("#card-reading .reading").innerText();
  await learner.locator("#card-reading .citations a").first().click();
  assert.equal(await learner.locator("#card-reading .references").getAttribute("open"), "");
  assert.match(await learner.locator("#card-reading .reference-citation").first().innerText(), /来源修订版本/);
  await capture(learner, "07-chinese-course-reader.png");
  await learner.locator("#interface-language").selectOption("en");
  assert.equal(await learner.locator("#card-reading .card-nav .primary").innerText(), "Next");
  assert.equal(await learner.locator("#card-reading .reading").innerText(), authored);
  assert.equal(await learner.locator("#card-reading .markdown-table").getAttribute("aria-label"), "Table");
  assert.equal(await learner.locator("#card-reading .references").getAttribute("open"), "");
  await learner.locator("#interface-language").selectOption("zh-CN");
  await jump(learner, "card-recognize");
  const form = learner.locator("#card-recognize .question");
  await form.getByRole("button", { name: "检查答案" }).click();
  assert.match(await form.locator(".result").innerText(), /请输入或选择答案/);
  await form.getByRole("radio", { name: "只提供人数" }).check();
  await form.getByRole("button", { name: "检查答案" }).click();
  assert.match(await form.locator(".result").innerText(), /请再试一次/);
  await form.getByRole("radio", { name: "姓名、使用时间和人数" }).check();
  await form.getByRole("button", { name: "检查答案" }).click();
  assert.match(await form.locator(".result").innerText(), /正确。/);
  await learner.locator("#interface-language").selectOption("en");
  assert.match(await form.locator(".result").innerText(), /Correct\. 完整信息/);
  assert.equal(await form.getByRole("radio", { name: "姓名、使用时间和人数" }).isChecked(), true);
  await learner.locator("#interface-language").selectOption("zh-CN");
  await jump(learner, "card-recall");
  await learner.locator("#card-recall .part input").fill("姓名");
  await learner.locator("#card-recall .question").getByRole("button", { name: "检查答案" }).click();
  assert.match(await learner.locator("#card-recall .result").innerText(), /正确/);
  await jump(learner, "card-explain");
  await learner.locator("#card-explain textarea").fill("整理桌椅，擦干净白板。");
  await learner.locator("#card-explain .question").getByRole("button", { name: "检查答案" }).click();
  await learner.getByRole("button", { name: "我已说明关键要点" }).click();
  await learner.getByRole("link", { name: "完成课程" }).click();
  await learner.locator("#course-complete").waitFor({ state: "visible" });
  assert.match(await learner.locator("#completion-practice-status").innerText(), /3\/3/);
  const [practice] = await Promise.all([learner.waitForEvent("download"), learner.locator("#completion-save-progress").click()]);
  const practiceBytes = await readFile(await practice.path());
  await learner.getByRole("link", { name: "复习练习题" }).click();
  await learner.locator("#clear-progress").click();
  await learner.locator("#open-progress").setInputFiles({ name: "practice.json", mimeType: "application/json", buffer: practiceBytes });
  await learner.waitForFunction(() => document.querySelector("#progress-status").textContent.includes("练习记录已打开"));
  assert.match(await learner.locator("#completion-practice-status").innerText(), /3\/3/);
  await jump(learner, "course-complete");
  await learner.setViewportSize({ width: 390, height: 844 });
  await learner.emulateMedia({ colorScheme: "dark" });
  assert.equal(await learner.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const [copy] = await Promise.all([learner.waitForEvent("download"), learner.getByRole("button", { name: "下载可编辑课程（JSON）" }).click()]);
  const copyBytes = await readFile(await copy.path());
  verifyLearner();
  await readerContext.close();

  const qaURL = await preview(page, "preview-review");
  const qa = await zhContext.newPage();
  const verifyQA = watch(qa);
  await qa.goto(origin + qaURL);
  await qa.locator("#review-card").selectOption("card-explain");
  await qa.locator("#review-answers").click();
  await qa.locator("#review-run").click();
  assert.match(await qa.locator("#qa-status").innerText(), /0 项失败/);
  assert.match(await qa.locator("#qa-answer-key, .qa-answer-key").last().innerText(), /参考答案与反馈/);
  assert.equal(await qa.locator("#save-progress").count(), 0);
  await qa.locator("#interface-language").selectOption("en");
  assert.match(await qa.locator("#qa-status").innerText(), /0 failed/);
  assert.equal(await qa.locator("#review-card").inputValue(), "card-explain");
  await qa.locator("#interface-language").selectOption("zh-CN");
  assert.match(await qa.locator("#qa-status").innerText(), /0 项失败/);
  verifyQA();
  await qa.close();
  await page.locator("#package").setInputFiles({ name: "editable-course.json", mimeType: "application/json", buffer: copyBytes });
  await status(page, "课程包已打开");
  assert.equal(await page.locator("#share-editable-package").isChecked(), false);
  const reopenedURL = await preview(page, "preview-review");
  const reopened = await zhContext.newPage();
  await reopened.goto(origin + reopenedURL);
  await reopened.locator("#review-run").click();
  assert.match(await reopened.locator("#qa-status").innerText(), /0 项失败/);
  // Legacy widget controls and steps also use the course locale.
  const mathPath = path.join(root, "examples/guided-math");
  const mathFiles = await Promise.all(["course.json", "addition.md", "worked-example.md", "long-addition.carry.json"].map(async name => ({
    path: name, text: await readFile(path.join(mathPath, name), "utf8")
  })));
  const mathCourse = JSON.parse(mathFiles[0].text);
  mathCourse.language = "zh-CN";
  mathFiles[0].text = JSON.stringify(mathCourse);
  await page.locator("#package").setInputFiles(upload("math-package.json", { format: "carry-package-files/1", files: mathFiles }));
  await status(page, "课程包已打开");
  const mathURL = await preview(page, "preview");
  const math = await zhContext.newPage();
  const verifyMath = watch(math);
  await math.goto(origin + mathURL);
  const activity = math.locator(".addition").first();
  assert.match(await activity.locator(".addition-status").innerText(), /先计算个位/);
  await activity.getByRole("button", { name: "提示" }).click();
  assert.match(await activity.locator(".addition-status").innerText(), /个位数字是什么/);
  await math.locator("#interface-language").selectOption("en");
  assert.match(await activity.locator(".addition-status").innerText(), /ones digit/);
  await math.locator("#interface-language").selectOption("zh-CN");
  await activity.locator('[data-slot="Sum-3"]').fill("3");
  await activity.getByRole("button", { name: "检查答案" }).click();
  assert.match(await activity.locator(".addition-status").innerText(), /进位/);
  verifyMath();
  verify();
  await zhContext.close();
}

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
  await page.setViewportSize({ width: 1440, height: 1420 });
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
  await page.setViewportSize({ width: 1440, height: 1180 });
  await capture(page, "02-learn-from-a-source.png");

  // Import the completed fictional example; the preparation starter itself
  // deliberately does not fabricate teaching content.
  await page.locator("#package").setInputFiles(upload("package-files.json", meetingProject));
  await status(page, "Package opened.");
  assert.equal(await page.locator("#share-editable-package").isChecked(), true);
  const learnerURL = await preview(page, "preview");
  const learnerContext = await browser.newContext(contextOptions(1080, 1350));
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
  await learner.setViewportSize({ width: 1080, height: 1650 });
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
  const authorContext = await browser.newContext(contextOptions(1080, 1760));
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
  await checkChinese(browser, origin);
  console.log(checkOnly ? "English and Simplified Chinese browser checks passed." : `Captured seven fictional-example screenshots in ${path.relative(root, screenshots)}; bilingual browser checks passed.`);
} finally {
  await browser?.close();
  if (server.listening) await new Promise(resolve => server.close(resolve));
  await rm(temporary, { recursive: true, force: true });
}
