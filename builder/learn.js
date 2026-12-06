import { t, currentLocale, setupBuilderLanguage, errorText } from "/i18n/builder-ui.mjs";
const $ = selector => document.querySelector(selector);
let project;
let prompt;
let dirty = false;
let busy = false;
const MAX_BYTES = 48 * 1024 * 1024;

let lastStatus = () => t("Open a package or prepare a transcript to begin.");
function status(compute) {
  lastStatus = typeof compute === "function" ? compute : () => compute;
  $("#status").textContent = lastStatus();
}
function changed() {
  dirty = true;
  $("#preview-link").hidden = true;
}
function canReplace() { return !dirty || confirm(t("Replace this package? Save package JSON first to keep your edits.")); }

function download(name, value, type = "application/json") {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showFile() {
  const entry = project.files[Number($("#files").value)];
  const isText = typeof entry.text === "string";
  $("#file-content").hidden = !isText;
  $("#binary").hidden = isText;
  $("#file-content").value = isText ? entry.text : "";
}

function editableManifest() {
  const entry = project?.files.find(file => file.path === "course.json");
  try {
    const course = JSON.parse(entry.text);
    if (course?.format === "education-course/0.2" &&
        (course.completion === undefined || (course.completion && typeof course.completion === "object" && !Array.isArray(course.completion)))) {
      return { entry, course };
    }
  } catch { /* Incomplete/invalid text is handled by the validator. */ }
  return null;
}

function syncEditableSharing() {
  const manifest = editableManifest();
  const control = $("#share-editable-package");
  control.disabled = !manifest;
  control.checked = manifest?.course.completion?.shareEditablePackage === true;
}

function openProject(value) {
  if (value?.format !== "carry-package-files/1" || !Array.isArray(value.files) || !value.files.length ||
      value.files.length > 1000 || value.files.some(entry => typeof entry?.path !== "string" ||
        ((typeof entry.text === "string") === (typeof entry.base64 === "string")))) {
    throw new Error("Choose a carry-package-files/1 JSON object containing files with path and either text or base64.");
  }
  project = value;
  const list = $("#files");
  list.replaceChildren();
  project.files.forEach((entry, index) => {
    const option = document.createElement("option");
    option.value = index;
    option.textContent = entry.path;
    list.append(option);
  });
  $("#package-editor").hidden = false;
  $("#preview-link").hidden = true;
  showFile();
  syncEditableSharing();
  dirty = false;
}

async function post(action, body) {
  const response = await fetch(`/${action}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The operation failed.");
  return result;
}

async function run(action) {
  if (busy) return;
  busy = true;
  $("main").inert = true;
  $("#interface-language").disabled = true;
  try { await action(); }
  catch (error) { status(() => errorText(error.message)); }
  finally { busy = false; $("main").inert = false; $("#interface-language").disabled = false; }
}

$("#transcript-file").addEventListener("change", event => run(async () => {
  const [file] = event.target.files;
  if (!file) return;
  if (file.size > 1024 * 1024) throw new Error("Choose a transcript up to 1 MiB.");
  $("#transcript").value = await file.text();
  dirty = true;
  status(() => t("Transcript loaded locally. Add your learning goals, then prepare the package."));
}));
for (const input of document.querySelectorAll("#title, #language, #goals, #transcript")) {
  input.addEventListener("input", () => { dirty = true; });
}
$("#prepare").addEventListener("click", () => run(async () => {
  if (project && !canReplace()) return;
  const result = await post("prepare", {
    title: $("#title").value, language: $("#language").value,
    goals: $("#goals").value, text: $("#transcript").value
  });
  openProject(result.project);
  prompt = result.prompt;
  $("#generation").disabled = false;
  dirty = true;
  status(() => t("Starter prepared. Save the AI generation request, give it to an approved assistant, then import its package JSON. The request includes the full transcript and goals."));
}));
$("#files").addEventListener("change", showFile);
$("#file-content").addEventListener("input", () => {
  project.files[Number($("#files").value)].text = $("#file-content").value;
  changed();
  syncEditableSharing();
});
$("#share-editable-package").addEventListener("change", event => {
  const manifest = editableManifest();
  if (!manifest) { syncEditableSharing(); return; }
  const { entry, course } = manifest;
  if (event.target.checked) {
    course.completion ??= {};
    course.completion.shareEditablePackage = true;
  } else if (course.completion) {
    delete course.completion.shareEditablePackage;
    if (!Object.keys(course.completion).length) delete course.completion;
  }
  entry.text = JSON.stringify(course, null, 2) + "\n";
  if (project.files[Number($("#files").value)] === entry) showFile();
  changed();
  syncEditableSharing();
});
$("#package").addEventListener("change", event => run(async () => {
  const [file] = event.target.files;
  event.target.value = "";
  if (!file || !canReplace()) return;
  if (file.size > MAX_BYTES) throw new Error("The package exceeds 48 MiB.");
  openProject(JSON.parse(await file.text()));
  prompt = null;
  $("#generation").disabled = true;
  status(() => t("Package opened. Review its files and validate before export."));
}));
$("#folder").addEventListener("change", event => run(async () => {
  const files = [...event.target.files];
  event.target.value = "";
  if (!files.length || !canReplace()) return;
  if (files.length > 1000 || files.reduce((sum, file) => sum + file.size, 0) > 40 * 1024 * 1024) {
    throw new Error("Choose a package up to 40 MiB and 1000 files.");
  }
  const entries = [];
  for (const file of files) {
    const path = file.webkitRelativePath.split("/").slice(1).join("/");
    if (path.split("/").some(segment => segment.startsWith("."))) throw new Error("Choose a content folder without hidden files or version-control metadata.");
    if (/\.(json|ya?ml|md|txt|vtt|srt)$/i.test(path)) entries.push({ path, text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()) });
    else {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let start = 0; start < bytes.length; start += 8192) binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
      entries.push({ path, base64: btoa(binary) });
    }
  }
  if (!entries.some(entry => entry.path === "course.json")) throw new Error("Choose the folder containing course.json directly.");
  openProject({ format: "carry-package-files/1", files: entries });
  prompt = null;
  $("#generation").disabled = true;
  status(() => t("Canonical package opened. Text files are editable and attachments are preserved. Validate to check references and schema."));
}));
$("#save").addEventListener("click", () => {
  if (!project) return status(() => t("Prepare or open a package first."));
  download("package-files.json", JSON.stringify(project, null, 2));
  dirty = false;
  status(() => t("Package download started. Keep it to reopen your edits."));
});
$("#generation").addEventListener("click", () => {
  if (prompt) download("generation-request.txt", prompt, "text/plain;charset=utf-8");
});
for (const action of ["preview", "preview-review", "export", "export-review"]) {
  $(`#${action}`).addEventListener("click", () => run(async () => {
    if (!project) throw new Error("Open or prepare a package first.");
    status(() => t("Validating package…"));
    const result = await post(action, project);
    if (action.startsWith("preview")) {
      $("#preview-link").href = result.url;
      $("#preview-link").hidden = false;
      status(() => action === "preview-review" ? t("Validated. Open Author Review preview to inspect answers and run checks.") : t("Validated. Open preview to review explanations, evidence and questions."));
    } else {
      dirty = false;
      status(() => action === "export-review" ? t("QA copy exported to {destination}. Open {file} to test the course. Do not share this copy with learners.", result) : t("Exported to {destination}. Share {file} after reviewing selected source quotations. Keep course/ as the editable source.", result));
    }
  }));
}
window.addEventListener("beforeunload", event => {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = true;
});

setupBuilderLanguage(() => {
  status(lastStatus);
});
$("#title").value = t("Meeting review");
$("#language").value = currentLocale();
