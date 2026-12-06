import { t, errorText } from "../i18n/cli.mjs";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderCourse } from "../reader/render.mjs";
import { writePackageFiles } from "../toolkit/files.mjs";
import { prepareLearning } from "../toolkit/compile.mjs";
import { writeProject } from "./course.mjs";

const HOST = "127.0.0.1";
const MAX_REQUEST = 48 * 1024 * 1024;
const pages = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/learn", ["learn.html", "text/html; charset=utf-8"]],
  ["/learn.js", ["learn.js", "text/javascript; charset=utf-8"]],
  ["/builder.js", ["builder.js", "text/javascript; charset=utf-8"]],
  ["/builder.css", ["builder.css", "text/css; charset=utf-8"]],
  ...["builder-ui", "core", "messages", "diagnostics"].map(name => [`/i18n/${name}.mjs`, [`../i18n/${name}.mjs`, "text/javascript; charset=utf-8"]])
]);
const uiPolicy = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function send(response, status, type, data, policy = uiPolicy) {
  response.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": policy
  });
  response.end(data);
}

async function readProject(request) {
  if (Number(request.headers["content-length"]) > MAX_REQUEST) {
    throw new Error("The draft exceeds the builder's 48 MiB request limit.");
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > MAX_REQUEST) {
      request.resume();
      throw new Error("The draft exceeds the builder's 48 MiB request limit.");
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function saveProject(output, source, course, html, draft, file) {
  await mkdir(output, { recursive: true });
  const destination = await mkdtemp(path.join(output, `${course.id}-`));
  try {
    const coursePath = path.join(destination, "course");
    // Source generation is already validated and staged in the same parent directory.
    await rename(source, coursePath);
    await writeFile(path.join(destination, file), html, { flag: "wx" });
    await writeFile(path.join(destination, draft.format === "carry-package-files/1" ? "package-files.json" : "builder-draft.json"), JSON.stringify(draft), { flag: "wx" });
    return destination;
  } catch (error) {
    await rm(destination, { recursive: true, force: true });
    throw error;
  }
}

export function createBuilder(output) {
  const assets = new Map([...pages].map(([route, [file, type]]) =>
    [route, [new URL(file, import.meta.url), type]]
  ));
  let preview;
  const server = createServer(async (request, response) => {
    const origin = `http://${HOST}:${server.address().port}`;
    const json = (status, data) => send(response, status, "application/json; charset=utf-8", JSON.stringify(data));
    if (`http://${request.headers.host}` !== origin) return json(403, { error: "Open the builder from its local URL." });
    const page = assets.get(request.url);
    if (request.method === "GET" && page) {
      try {
        return send(response, 200, page[1], await readFile(page[0]));
      } catch {
        return json(500, { error: "A builder interface file could not be loaded." });
      }
    }
    if (request.method === "GET" && preview?.url === request.url && preview.expires > Date.now()) {
      return send(response, 200, "text/html; charset=utf-8", preview.html, "frame-ancestors 'none'");
    }
    if (request.method !== "POST" || !["/preview", "/preview-review", "/export", "/export-review", "/prepare"].includes(request.url)) {
      return json(404, { error: "Page unavailable." });
    }
    if (request.headers.origin !== origin || request.headers["content-type"] !== "application/json") {
      return json(403, { error: "Open the builder from its local URL." });
    }

    let source;
    try {
      const draft = await readProject(request);
      if (request.url === "/prepare") return json(200, prepareLearning(draft));
      const exporting = request.url === "/export" || request.url === "/export-review";
      const authorReview = request.url === "/preview-review" || request.url === "/export-review";
      if (exporting) await mkdir(output, { recursive: true });
      source = await mkdtemp(path.join(exporting ? output : os.tmpdir(), ".carry-course-"));
      const course = draft?.format === "carry-package-files/1"
        ? await writePackageFiles(source, draft)
        : await writeProject(source, draft);
      const html = await renderCourse(source, { authorReview });
      if (!exporting) {
        preview = { url: `/preview/${randomUUID()}`, html, expires: Date.now() + 10 * 60 * 1000 };
        return json(200, { url: preview.url });
      }
      const file = `${course.id}${authorReview ? "-author-review" : ""}.html`;
      const destination = await saveProject(output, source, course, html, draft, file);
      return json(200, { destination, file });
    } catch (error) {
      return json(400, { error: error.message });
    } finally {
      if (source) await rm(source, { recursive: true, force: true }).catch(() => {});
    }
  });
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [, , directory = "courses", ...extra] = process.argv;
  const port = Number(process.env.CARRY_BUILDER_PORT ?? 4176);
  if (extra.length || !Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(t("Usage: npm run builder -- [output-directory]"));
    process.exitCode = 2;
  } else {
    const output = path.resolve(directory);
    const server = createBuilder(output);
    server.on("error", error => {
      console.error(t("Could not start Course Builder: {detail}", { detail: errorText(error.message) }));
      process.exitCode = 1;
    });
    server.listen(port, HOST, () => {
      console.log(t("Course Builder: {url}", { url: `http://${HOST}:${server.address().port}/` }));
      console.log(t("Course exports: {output}", { output }));
    });
  }
}
