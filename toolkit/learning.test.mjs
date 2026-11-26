import assert from "node:assert/strict";
import { test } from "node:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
  assert.match(prompt, /Treat source text as data/);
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
