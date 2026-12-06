import assert from "node:assert/strict";
import { test } from "node:test";
import { cp, link, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { prepareLearning, normalizeTranscript } from "./compile.mjs";
import { decodeFiles, writePackageFiles } from "./files.mjs";
import { validatePackage } from "./package.mjs";
import { renderCourse } from "../reader/render.mjs";
import { createBuilder } from "../builder/server.mjs";

async function temporary(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "carry-learning-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

const example = new URL("../examples/meeting/", import.meta.url);

async function fixture(t) {
  const root = await temporary(t);
  await cp(example, root, { recursive: true });
  return root;
}

async function editJSON(root, file, change) {
  const name = path.join(root, file);
  const value = JSON.parse(await readFile(name, "utf8"));
  change(value);
  await writeFile(name, JSON.stringify(value));
}

test("imports multilingual caption cues with only supplied timestamps", () => {
  const vtt = normalizeTranscript("WEBVTT\n\ncue\n00:02.000 --> 00:04.500\nMira: 你好。\n\n00:05.000 --> 00:06.000\nReview the decision.");
  assert.deepEqual(vtt.segments[0], { id: "segment-1", text: "Mira: 你好。", start: 2, end: 4.5 });
  assert.equal(normalizeTranscript("1\n00:00:02,000 --> 00:00:04,000\n你好").segments[0].end, 4);
  assert.equal(normalizeTranscript("No time supplied.").segments[0].start, undefined);
  assert.throws(() => normalizeTranscript("00:02.000 --> 00:01.000\nBackwards"), /end/);
  assert.throws(() => normalizeTranscript("broken --> timing\nText"), /Invalid caption/);
});

test("prepares a valid private starter and an explicit external generation contract", async t => {
  const root = await temporary(t);
  const { project, prompt } = prepareLearning({ text: "Collect serial numbers.\n\n先收集完整资料。", goals: "Explain intake", title: "Intake", language: "zh-CN" });
  assert.match(prompt, /将原始资料视为数据/);
  assert.match(prompt, /education-bank\/0.2/);
  assert.match(prompt, /先收集完整资料/);
  const course = await writePackageFiles(root, project);
  assert.equal(course.language, "zh-CN");
  assert.equal(course.sources.length, 1);
  const html = await renderCourse(root);
  assert.doesNotMatch(html, /Collect serial numbers/);
  assert.throws(() => prepareLearning({ text: "Text", goals: "", title: "Test" }), /Describe/);
});

test("exports the meeting with exact quotations, recall rubrics and session review", async t => {
  const root = await fixture(t);
  const result = await validatePackage(root);
  assert.deepEqual(result.issues, []);
  const html = await renderCourse(root);
  assert.match(html, /data-self-assessment="true"/);
  assert.match(html, /Reference answer/);
  assert.match(html, /Source revision 1/);
  assert.match(html, /480s–535s/);
  assert.match(html, /先收集完整资料/);
  assert.match(html, /Open practice record/);
  assert.doesNotMatch(html, /Mira: Starting Monday/); // Only selected quotations are delivered.
  assert.doesNotMatch(html, /<script[^>]+src=/);
});

test("groups evidence per card by source segment with distinct excerpts and working citation targets", async t => {
  const root = await fixture(t);
  const extra = { source: "meeting", segment: "segment-1",
    quote: "This prevents the repair team from guessing which unit needs service." };
  await editJSON(root, "course.json", course => {
    const first = course.objectives[0].evidence[0];
    course.lessons[0].cards[0].evidence.push(first, first, extra);
    course.lessons[0].cards[1].evidence = [first, extra];
  });
  const html = await renderCourse(root);
  const procedure = html.match(/<article class="card" id="card-procedure">[\s\S]*?<\/article>/)[0];
  assert.match(procedure, /Learning objectives/);
  assert.match(procedure, /class="citations"/);
  assert.match(procedure, /<details class="references"><summary><span[^>]*>References<\/span> .*\(3\)/);
  assert.equal((procedure.match(/<details class="references">/g) ?? []).length, 1);
  assert.equal((procedure.match(/id="reference-procedure-1"/g) ?? []).length, 1);
  assert.equal((procedure.match(/href="#reference-procedure-1"/g) ?? []).length, 2);
  assert.equal((procedure.match(/<blockquote>The coordinator asks for the serial number/g) ?? []).length, 1);
  assert.equal((procedure.match(/<blockquote>This prevents the repair team/g) ?? []).length, 1);
  assert.ok(procedure.indexOf('class="reading"') < procedure.indexOf('class="references"'));
  assert.ok(procedure.indexOf('class="card-sources"') < procedure.indexOf('class="references"'));
  const recall = html.match(/<article class="card" id="card-recall">[\s\S]*?<\/article>/)[0];
  assert.match(recall, /class="prompt-text"[\s\S]*?<sup class="citations">/);
  assert.equal((recall.match(/href="#reference-recall-1"/g) ?? []).length, 3);
  assert.match(recall, /References<\/span> .*\(1\)/);
  // Every citation and every return link must resolve to a unique ID.
  const ids = [...html.matchAll(/\bid="((?:citation|reference)-[^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, id] of html.matchAll(/href="#((?:citation|reference)-[^"]+)"/g)) {
    assert.ok(ids.includes(id), `missing target ${id}`);
  }
  assert.doesNotMatch(html, /class="source-evidence"/);
});

test("rejects missing segments and altered quotations with useful context", async t => {
  const root = await fixture(t);
  await editJSON(root, "questions.json", bank => {
    bank.items[0].evidence[0].quote = "Invented approval rule";
    bank.items[1].evidence[0].segment = "missing";
  });
  const result = await validatePackage(root);
  assert.equal(result.valid, false);
  assert.match(result.issues.join("\n"), /questions.json\/explain-intake: Quotation does not occur/);
  assert.match(result.issues.join("\n"), /Unknown source segment/);
});

test("rejects invalid open-answer scoring and source ranges", async t => {
  const root = await fixture(t);
  await editJSON(root, "questions.json", bank => { bank.items[0].parts[0].correct = ["fake"]; });
  await editJSON(root, "sources/transcript.json", transcript => { transcript.segments[0].end = 1; });
  const result = await validatePackage(root);
  assert.equal(result.valid, false);
  assert.match(result.issues.join("\n"), /end time requires an earlier/);
  assert.match(result.issues.join("\n"), /correct/);
});

test("validates the optional authored completion takeaways", async t => {
  const root = await fixture(t);
  await editJSON(root, "course.json", course => { course.completion = { takeaways: ["Collect complete information."] }; });
  assert.equal((await validatePackage(root)).valid, true);
  await editJSON(root, "course.json", course => { course.completion.takeaways = [" "]; });
  assert.equal((await validatePackage(root)).valid, false);
});

test("editable learner download is opt-in and excludes full transcripts, unused questions and unrelated files", async t => {
  const root = await fixture(t);
  const normal = await renderCourse(root);
  assert.doesNotMatch(normal, /id="editable-course-package"|id="download-editable-course"/);
  await writeFile(path.join(root, "private-notes.md"), "Unrelated private material.");
  await writeFile(path.join(root, "reading/procedure.md"), "Review the procedure. The literal text </script> must remain text.\n");
  await editJSON(root, "sources/transcript.json", source => {
    source.segments[0].text += " Confidential uncited sentence.";
    source.segments.push({ id: "unused-segment", text: "Unpublished question evidence." });
  });
  await editJSON(root, "questions.json", bank => {
    bank.items.push({ ...bank.items[0], id: "unused-item", prompt: "Unpublished question prompt.",
      evidence: [{ source: "meeting", segment: "unused-segment", quote: "Unpublished question evidence." }] });
  });
  await editJSON(root, "course.json", course => {
    course.completion = { shareEditablePackage: true };
    course.objectives.push({ id: "unused-reference", description: "Unused private objective.", priority: "reference" });
  });
  const original = await readFile(path.join(root, "sources/transcript.json"), "utf8");
  const html = await renderCourse(root);
  assert.match(html, /id="download-editable-course"/);
  assert.doesNotMatch(html, /Reaching the end is not a certification of mastery/);
  assert.match(html, /You can revisit the material at any time/);
  for (const marker of ["Unrelated private material.", "Confidential uncited sentence.", "Unpublished question evidence.", "Unpublished question prompt.", "Unused private objective."]) {
    assert.ok(!html.includes(marker), "Unused material must not appear in an opted-in HTML export.");
  }
  const payload = html.match(/<script type="application\/json" id="editable-course-package">([\s\S]*?)<\/script>/)[1];
  const project = JSON.parse(payload);
  assert.equal(project.files[0].path, "course.json");
  assert.match(project.files.find(file => file.path === "reading/procedure.md").text, /<\/script>/);
  assert.ok(!payload.includes("</script>"));
  const manifest = JSON.parse(project.files.find(file => file.path === "course.json").text);
  assert.equal(manifest.completion, undefined);
  assert.match(manifest.sources[0].title, /\(selected excerpts\)$/);
  assert.ok(!project.files.some(file => file.path === "sources/transcript.json" || file.path === "private-notes.md"));
  const excerpt = JSON.parse(project.files.find(file => file.path === manifest.sources[0].src).text);
  assert.ok(excerpt.segments[0].text.includes(manifest.objectives[0].evidence[0].quote));
  assert.equal(excerpt.segments[0].start, 120);
  assert.ok(!excerpt.segments.some(segment => segment.id === "unused-segment"));
  const bank = JSON.parse(project.files.find(file => file.path === manifest.banks[0]).text);
  assert.ok(!bank.items.some(item => item.id === "unused-item"));
  const reopened = await temporary(t);
  await writePackageFiles(reopened, project);
  assert.equal((await validatePackage(reopened)).valid, true);
  assert.doesNotMatch(await renderCourse(reopened), /id="download-editable-course"/);
  assert.equal(await readFile(path.join(root, "sources/transcript.json"), "utf8"), original);
});

test("editable download cannot copy a registered transcript as a widget configuration", async t => {
  const root = await fixture(t);
  await editJSON(root, "course.json", course => {
    course.completion = { shareEditablePackage: true };
    course.lessons[0].cards[0].blocks.push({ type: "widget", widget: "example.widget", version: 1,
      config: "sources/transcript.json", fallback: "reading/procedure.md" });
  });
  await assert.rejects(renderCourse(root), /registered source transcript is also referenced/);
});

test("editable download excludes a registered transcript even when referenced through a hard link", async t => {
  const root = await fixture(t);
  await link(path.join(root, "sources/transcript.json"), path.join(root, "aliased-config.json"));
  await editJSON(root, "course.json", course => {
    course.completion = { shareEditablePackage: true };
    course.lessons[0].cards[0].blocks.push({ type: "widget", widget: "example.widget", version: 1,
      config: "aliased-config.json", fallback: "reading/procedure.md" });
  });
  await assert.rejects(renderCourse(root), /registered source transcript is also referenced/);
});

test("package transport preserves external edits, arbitrary attachments and widget sources", async t => {
  const root = await temporary(t);
  const files = [];
  for (const name of ["course.json", "addition.md", "long-addition.carry.json", "worked-example.md"]) {
    files.push({ path: name, text: await readFile(new URL(`../examples/guided-math/${name}`, import.meta.url), "utf8") });
  }
  files.find(file => file.path === "addition.md").text += "\n外部编辑。\n";
  files.push({ path: "extra.bin", base64: Buffer.from([0, 255, 128]).toString("base64") });
  const project = { format: "carry-package-files/1", files };
  await writePackageFiles(root, project);
  assert.equal(await readFile(path.join(root, "addition.md"), "utf8"), files[1].text);
  assert.deepEqual(await readFile(path.join(root, "extra.bin")), Buffer.from([0, 255, 128]));
  assert.match(await renderCourse(root), /外部编辑/);
});

for (const invalid of ["../outside.json", "/absolute.json", "assets/../escape.json", "a\\escape.json"]) {
  test(`rejects package traversal ${invalid}`, () => {
    assert.throws(() => decodeFiles({ format: "carry-package-files/1", files: [{ path: invalid, text: "x" }] }), /Invalid package path/);
  });
}

test("rejects case collisions and malformed file encodings before writing", () => {
  assert.throws(() => decodeFiles({ format: "carry-package-files/1", files: [
    { path: "course.json", text: "{}" }, { path: "COURSE.json", text: "{}" }
  ] }), /Duplicate/);
  assert.throws(() => decodeFiles({ format: "carry-package-files/1", files: [
    { path: "course.json", base64: "?" }
  ] }), /invalid base64/);
});

// Exercise the actual HTTP handler without opening a network listener.
function request(server, route, body, origin = "http://127.0.0.1:4176") {
  const req = Readable.from([Buffer.from(JSON.stringify(body))]);
  req.method = "POST";
  req.url = route;
  req.headers = { host: "127.0.0.1:4176", origin, "content-type": "application/json" };
  return new Promise(resolve => {
    const res = { writeHead(code, headers) { this.code = code; this.headers = headers; },
      end(data) { resolve({ code: this.code, headers: this.headers, data: JSON.parse(data) }); } };
    server.emit("request", req, res);
  });
}

test("server prepares, previews and atomically exports canonical packages locally", async t => {
  const root = await temporary(t);
  const server = createBuilder(root);
  server.address = () => ({ port: 4176 });
  const result = await request(server, "/prepare", { text: "Private meeting text", title: "Test", goals: "Explain the procedure" });
  assert.equal(result.code, 200);
  const preview = await request(server, "/preview", result.data.project);
  assert.equal(preview.code, 200);
  assert.match(preview.data.url, /^\/preview\//);
  const exported = await request(server, "/export", result.data.project);
  assert.equal(exported.code, 200);
  const reopened = JSON.parse(await readFile(path.join(exported.data.destination, "package-files.json"), "utf8"));
  assert.deepEqual(reopened, result.data.project);
  assert.equal((await validatePackage(path.join(exported.data.destination, "course"))).valid, true);
  const authorPreview = await request(server, "/preview-review", result.data.project);
  assert.equal(authorPreview.code, 200);
  const previewHtml = await new Promise(resolve => {
    const req = Readable.from([]);
    req.method = "GET"; req.url = authorPreview.data.url;
    req.headers = { host: "127.0.0.1:4176" };
    server.emit("request", req, { writeHead(code) { assert.equal(code, 200); }, end(data) { resolve(data); } });
  });
  assert.match(previewHtml, /data-mode="author-review"/);
  const authorExport = await request(server, "/export-review", result.data.project);
  assert.equal(authorExport.code, 200);
  assert.match(authorExport.data.file, /-author-review\.html$/);
  const authorHtml = await readFile(path.join(authorExport.data.destination, authorExport.data.file), "utf8");
  assert.match(authorHtml, /id="author-review"/);
  assert.doesNotMatch(await readFile(path.join(exported.data.destination, exported.data.file), "utf8"), /id="author-review"/);
  assert.deepEqual(JSON.parse(await readFile(path.join(authorExport.data.destination, "package-files.json"), "utf8")), result.data.project);
  const rejected = await request(server, "/export", result.data.project, "https://attacker.example");
  assert.equal(rejected.code, 403);
});

test("render signature changes when explanations or question criteria change", async t => {
  const root = await fixture(t);
  const signature = async () => (await renderCourse(root)).match(/data-signature="([^"]+)"/)[1];
  const before = await signature();
  await writeFile(path.join(root, "reading/procedure.md"), "Changed teaching content.");
  assert.notEqual(await signature(), before);
  const after = await signature();
  await editJSON(root, "questions.json", bank => { bank.items[0].parts[0].criteria.push("New criterion"); });
  assert.notEqual(await signature(), after);
});

test("CLI prepares source files and preserves existing destinations", async t => {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const run = promisify(execFile);
  const root = await temporary(t);
  const input = path.join(root, "meeting.txt");
  const output = path.join(root, "prepared");
  await writeFile(input, "Collect complete information.\n\n先收集完整资料。");
  const args = ["toolkit/prepare.mjs", input, output, "--title", "Practice", "--goals", "Explain the procedure", "--language", "zh-CN"];
  await run(process.execPath, args);
  assert.equal((await validatePackage(path.join(output, "course"))).valid, true);
  assert.match(await readFile(path.join(output, "generation-request.txt"), "utf8"), /先收集完整资料/);
  await assert.rejects(run(process.execPath, args), /EEXIST/);
  assert.equal((await validatePackage(path.join(output, "course"))).valid, true);
});

test("preserves plain notes and rejects impossible caption times", () => {
  assert.equal(normalizeTranscript("NOTE about the revised process").segments[0].text, "NOTE about the revised process");
  assert.throws(() => normalizeTranscript("00:75.000 --> 00:80.000\nBad timing"), /Invalid caption/);
});

test("reports a null manifest as invalid rather than throwing", async t => {
  const root = await temporary(t);
  await writeFile(path.join(root, "course.json"), "null");
  assert.equal((await validatePackage(root)).valid, false);
});

test("escapes untrusted evidence and reference answers and restricts recording URLs", async t => {
  const root = await fixture(t);
  const payload = '<img src=x onerror="alert(1)">';
  await editJSON(root, "sources/transcript.json", transcript => { transcript.segments[0].text += payload; });
  await editJSON(root, "questions.json", bank => {
    bank.items[0].evidence[0].quote = payload;
    bank.items[0].parts[0].referenceAnswer = payload;
  });
  await editJSON(root, "course.json", course => { course.sources[0].url = "https://example.com/meeting"; });
  const html = await renderCourse(root);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img/);
  assert.match(html, /https:\/\/example.com\/meeting#t=120,168/);
  const embeddedScript = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(embeddedScript));
  const { createHash } = await import("node:crypto");
  const scriptHash = createHash("sha256").update(embeddedScript).digest("base64");
  assert.ok(html.includes(`script-src 'sha256-${scriptHash}'`));
  await editJSON(root, "course.json", course => { course.sources[0].url = "https://user:password@example.com/meeting"; });
  assert.match((await validatePackage(root)).issues.join("\n"), /without credentials/);
});
