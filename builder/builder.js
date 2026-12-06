const $ = selector => document.querySelector(selector);
const iconPaths = {
  up: ["m5 12 7-7 7 7", "M12 19V5"],
  down: ["M12 5v14", "m19 12-7 7-7-7"],
  remove: ["M3 6h18", "M8 6V4h8v2", "M5 6l1 14h12l1-14", "M10 11v5", "M14 11v5"]
};
const mediaKinds = {
  image: ".png,.jpg,.jpeg,.gif,.webp,.avif",
  pdf: ".pdf",
  audio: ".mp3,.ogg,.wav,.m4a",
  video: ".mp4,.webm"
};
const blockNames = { markdown: "Reading", media: "Media", questions: "Question" };
const newId = prefix => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
const reading = () => ({ id: newId("reading"), type: "markdown", body: "" });
const card = () => ({ id: newId("card"), title: "Untitled card", blocks: [reading()] });
const lesson = () => ({ id: newId("lesson"), title: "Untitled lesson", cards: [card()] });
const choice = (correct = false) => ({ id: newId("option"), label: "", correct });

let project = {
  format: "carry-course-draft/1",
  id: newId("course"),
  title: "Untitled course",
  language: "en",
  license: "",
  revision: 1,
  lessons: [lesson()]
};
let selected = project.lessons[0].cards[0].id;
let dirty = false;
let busy = false;
let readingFiles = 0;
let fieldNumber = 0;

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value != null) node.setAttribute(key, value);
  }
  node.append(...children.flat());
  return node;
}

function button(label, action, attributes = {}) {
  const node = element("button", { type: "button", ...attributes }, label);
  node.addEventListener("click", action);
  return node;
}

function iconButton(symbol, label, action, disabled = false) {
  const node = button("", action, { class: "icon", "aria-label": label, title: label });
  node.disabled = disabled;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2",
    "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true"
  })) svg.setAttribute(key, value);
  for (const d of iconPaths[symbol]) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  node.append(svg);
  return node;
}

function announce(message, state = "", previewUrl) {
  $("#message").hidden = !message;
  $("#message").dataset.state = state;
  $("#status").textContent = message;
  const link = $("#preview-link");
  link.hidden = !previewUrl;
  if (previewUrl) link.href = previewUrl;
  else link.removeAttribute("href");
}

function changed() {
  dirty = true;
  if (!$("#preview-link").hidden) announce("The preview is out of date. Preview again to check these changes.");
}

function updateToolbar() {
  for (const control of document.querySelectorAll(".topbar button")) {
    control.disabled = busy || readingFiles > 0;
  }
}

function field(label, target, key, settings = {}) {
  const { options, multiline, onChange, type = "text", className } = settings;
  let input;
  if (options) {
    input = element("select", {}, options.map(([value, text]) => element("option", { value }, text)));
  } else if (multiline) {
    input = element("textarea", { rows: multiline, class: className });
  } else {
    input = element("input", { type, ...(type === "number" ? { min: "1", step: "1" } : {}) });
  }
  input.value = target[key] ?? "";
  input.id = `field-${++fieldNumber}`;
  input.addEventListener(options ? "change" : "input", () => {
    target[key] = type === "number" ? input.valueAsNumber : input.value;
    changed();
    onChange?.(input);
  });
  return element("div", { class: "field" }, element("label", { for: input.id }, label), input);
}

function binary(label, checked, action, name) {
  const input = element("input", name ? { type: "radio", name } : { type: "checkbox" });
  input.checked = Boolean(checked);
  input.addEventListener("change", () => {
    changed();
    action(input.checked);
  });
  return element("label", { class: "binary" }, input, label);
}

function toolsFor(list, index, label, rerender, canRemove = true) {
  const move = direction => {
    const [item] = list.splice(index, 1);
    list.splice(index + direction, 0, item);
    changed();
    rerender();
  };
  return [
    iconButton("up", `Move ${label} up`, () => move(-1), index === 0),
    iconButton("down", `Move ${label} down`, () => move(1), index === list.length - 1),
    iconButton("remove", `Remove ${label}`, () => {
      if (!confirm(`Remove this ${label}?`)) return;
      list.splice(index, 1);
      changed();
      rerender();
    }, !canRemove)
  ];
}

function selection() {
  for (const unit of project.lessons) {
    const item = unit.cards.find(entry => entry.id === selected);
    if (item) return { unit, item };
  }
  const unit = project.lessons[0];
  const item = unit?.cards[0];
  selected = item?.id;
  return { unit, item };
}

function choose(id, focus = false) {
  selected = id;
  renderOutline();
  renderEditor();
  if (focus) $("#editor-title")?.focus();
}

function renderOutline() {
  $("#outline").replaceChildren(...project.lessons.map(unit => {
    const title = element("p", { class: "lesson-name" }, unit.title || "Untitled lesson");
    const items = unit.cards.map(item => element("li", {},
      button(item.title || "Untitled card", () => choose(item.id, true), {
        class: "card-link",
        "aria-current": selected === item.id ? "true" : null
      })
    ));
    const add = button("Add card", () => {
      const item = card();
      unit.cards.push(item);
      changed();
      choose(item.id, true);
    }, { class: "add-card", "aria-label": `Add card to ${unit.title || "lesson"}` });
    return element("section", { class: "lesson" }, title, element("ul", { class: "lesson-list" }, items), add);
  }));
}

function renderMetadata() {
  $("#metadata").replaceChildren(
    field("Course title", project, "title"),
    field("Language tag", project, "language"),
    field("License or rights notice", project, "license"),
    field("Course ID", project, "id"),
    field("Revision", project, "revision", { type: "number" }),
    field("Completion takeaways (optional, one per line)", project, "completionTakeaways", { multiline: 4 }),
    binary("Allow learners to download an editable course copy", project.shareEditablePackage === true, checked => {
      project.shareEditablePackage = checked;
    }),
    element("p", { class: "muted" }, "Opt in only if you can share the course readings, referenced files, answer keys and selected source excerpts. Review the downloadable copy before sharing.")
  );
  $("#course-settings").open = !project.license;
}

function attach(label, block, key, accept) {
  const input = element("input", { type: "file", accept, id: `field-${++fieldNumber}` });
  const name = element("p", { class: "muted" }, block[key]?.name || "No file attached");
  const labelNode = element("div", { class: "field" }, element("label", { for: input.id }, label), input);
  input.addEventListener("change", () => {
    const [file] = input.files;
    if (!file) return;
    if (file.size > 32 * 1024 * 1024 || file.size === 0) {
      announce("Choose a nonempty file of 32 MiB or smaller.", "error");
      input.value = "";
      return;
    }
    const reader = new FileReader();
    const previous = block[key];
    block[key] = null;
    input.disabled = true;
    readingFiles += 1;
    updateToolbar();
    name.textContent = "Reading file…";
    changed();
    reader.addEventListener("load", () => {
      block[key] = { name: file.name, base64: String(reader.result).split(",")[1] };
      if (document.getElementById(block.id)) {
        const focused = document.activeElement === input || document.activeElement === document.body;
        renderEditor();
        if (focused) document.getElementById(block.id)?.querySelector(`[data-file-target="${key}"]`)?.focus();
      }
    });
    reader.addEventListener("error", () => {
      block[key] = previous;
      input.disabled = false;
      input.value = "";
      name.textContent = previous?.name || "No file attached";
      announce("The file could not be read. Try attaching it again.", "error");
    });
    reader.addEventListener("loadend", () => {
      readingFiles -= 1;
      updateToolbar();
    });
    reader.readAsDataURL(file);
  });
  input.setAttribute("data-file-target", key);
  return element("div", {}, labelNode, name);
}

function editMedia(block) {
  const fields = [
    field("Media type", block, "kind", {
      options: [["image", "Image"], ["pdf", "PDF"], ["audio", "Audio"], ["video", "Video"]],
      onChange: () => { block.file = null; renderEditor(); }
    }),
    attach("Media file", block, "file", mediaKinds[block.kind]),
    field("Description", block, "description")
  ];
  if (block.kind === "image" && block.file) {
    const ext = block.file.name.split(".").pop().toLowerCase();
    const types = { png: "png", jpg: "jpeg", jpeg: "jpeg", gif: "gif", webp: "webp", avif: "avif" };
    if (Object.hasOwn(types, ext)) fields.push(element("img", {
      class: "image-preview",
      alt: block.description || "Attached image",
      src: `data:image/${types[ext]};base64,${block.file.base64}`
    }));
  }
  if (["audio", "video"].includes(block.kind)) {
    fields.push(field("Transcript (Markdown)", block, "transcript", { multiline: 4 }));
  }
  if (block.kind === "video") fields.push(attach("WebVTT captions", block, "captions", ".vtt"));
  return fields;
}

function editChoices(block) {
  const single = block.kind === "single-choice";
  const rows = block.options.map((option, index) => element("div", { class: "choice" },
    field(`Choice ${index + 1}`, option, "label"),
    binary("Correct", option.correct, value => {
      if (single) for (const entry of block.options) entry.correct = false;
      option.correct = value;
    }, single ? block.id : undefined),
    iconButton("remove", `Remove choice ${index + 1}`, () => {
      block.options.splice(index, 1);
      changed();
      renderEditor();
    }, block.options.length <= 2)
  ));
  return element("fieldset", { class: "options" }, element("legend", {}, "Answer choices"), rows,
    button("Add choice", () => {
      block.options.push(choice());
      changed();
      renderEditor();
      const group = document.getElementById(block.id);
      [...group.querySelectorAll(".choice input[type='text']")].at(-1)?.focus();
    })
  );
}

function editQuestion(block) {
  const typed = block.kind === "exact-text";
  const cards = project.lessons.flatMap(unit => unit.cards.map(item =>
    [item.id, `${unit.title} / ${item.title}`]
  ));
  const answerFields = typed ? [
    field("Accepted answers (one per line)", block, "accepted", { multiline: 3 }),
    field("Case matching", block, "normalization", {
      options: [["trim", "Match case"], ["trim-ascii-case-insensitive", "Ignore ASCII case"]]
    })
  ] : [editChoices(block), binary("Shuffle choices", block.shuffleOptions, value => { block.shuffleOptions = value; })];
  return [
    element("div", { class: "fields" },
      field("Question type", block, "kind", {
        options: [["single-choice", "Single choice"], ["multiple-selection", "Multiple selection"], ["exact-text", "Typed answer"]],
        onChange: () => {
          if (block.kind === "single-choice") {
            const first = block.options.find(option => option.correct);
            for (const option of block.options) option.correct = option === first;
          }
          renderEditor();
        }
      }),
      field("Mode", block, "mode", { options: [["knowledge-check", "Knowledge check"], ["practice", "Practice"]] })
    ),
    field("Prompt", block, "prompt", { multiline: 3 }),
    ...(typed ? [field("Answer label", block, "label")] : []),
    ...answerFields,
    element("details", {}, element("summary", {}, "Feedback and explanation"),
      field("Hint", block, "hint", { multiline: 2 }),
      field("Feedback", block, "feedback", { multiline: 2 }),
      field("Explanation card", block, "explanationCard", { options: [["", "None"], ...cards] }),
      field("Question revision", block, "revision", { type: "number" })
    )
  ];
}

function renderEditor() {
  const { unit, item } = selection();
  const editor = $("#editor");
  if (!item) {
    editor.replaceChildren(element("p", {}, "Add a lesson or card to continue."));
    return;
  }
  function refresh() {
    const remainingCards = project.lessons.flatMap(unit => unit.cards);
    const cardIds = new Set(remainingCards.map(card => card.id));
    for (const block of remainingCards.flatMap(card => card.blocks)) {
      if (block.explanationCard && !cardIds.has(block.explanationCard)) block.explanationCard = "";
    }
    selection();
    renderOutline();
    renderEditor();
    $("#editor-title")?.focus();
  }
  const blocks = item.blocks.map((block, index) => {
    const fields = block.type === "markdown" ? [
      field("Markdown", block, "body", { multiline: 8, className: "reading" })
    ] : block.type === "media" ? editMedia(block) : editQuestion(block);
    return element("section", { class: "block", id: block.id },
      element("header", { class: "section-bar" },
        element("h3", {}, blockNames[block.type]),
        element("div", { class: "block-tools" }, toolsFor(item.blocks, index, "block", refresh))
      ),
      fields
    );
  });
  function add(type) {
    let block;
    if (type === "markdown") block = reading();
    else if (type === "media") block = { id: newId("media"), type, kind: "image", description: "" };
    else block = {
      id: newId("question"), type, kind: "single-choice", revision: 1, label: "Answer",
      mode: "knowledge-check", prompt: "", shuffleOptions: true, normalization: "trim",
      options: [choice(true), choice()]
    };
    item.blocks.push(block);
    changed();
    renderEditor();
    document.getElementById(block.id)?.querySelector("textarea, select, input")?.focus();
  }
  const names = field("Lesson title", unit, "title", { onChange: renderOutline });
  const title = field("Card title", item, "title", { onChange: renderOutline });
  editor.replaceChildren(
    element("header", { class: "editor-header" },
      element("div", { class: "section-bar" },
        element("h2", { id: "editor-title", tabindex: "-1" }, "Card"),
        element("div", { class: "block-tools" }, toolsFor(unit.cards, unit.cards.indexOf(item), "card", refresh, unit.cards.length > 1))
      ),
      element("div", { class: "fields" }, names, title),
      element("details", {}, element("summary", {}, "Manage lesson"),
        element("div", { class: "block-tools" }, toolsFor(project.lessons, project.lessons.indexOf(unit), "lesson", refresh, project.lessons.length > 1))
      )
    ),
    ...blocks,
    element("div", { class: "actions add-content" },
      button("Add reading", () => add("markdown")),
      button("Attach media", () => add("media")),
      button("Add question", () => add("questions"))
    )
  );
}

function render() {
  renderMetadata();
  renderOutline();
  renderEditor();
}

function draftLooksValid(draft) {
  const knownQuestions = ["single-choice", "multiple-selection", "exact-text"];
  return draft?.format === "carry-course-draft/1" && typeof draft.id === "string" &&
    Array.isArray(draft.lessons) && Boolean(draft.lessons.length) && draft.lessons.every(unit =>
      typeof unit?.id === "string" && typeof unit.title === "string" &&
      Array.isArray(unit.cards) && Boolean(unit.cards.length) && unit.cards.every(item =>
        typeof item?.id === "string" && typeof item.title === "string" &&
        Array.isArray(item.blocks) && item.blocks.every(block =>
          typeof block?.id === "string" && Object.hasOwn(blockNames, block.type) &&
          (block.type !== "media" || Object.hasOwn(mediaKinds, block.kind)) &&
          (block.type !== "questions" || (knownQuestions.includes(block.kind) &&
            Array.isArray(block.options) && block.options.every(option => typeof option?.id === "string")))
        )
      )
    );
}

async function request(action) {
  if (busy || readingFiles) return;
  busy = true;
  updateToolbar();
  const editing = $(".layout");
  editing.inert = true;
  const previewing = action.startsWith("preview");
  const authorReview = action.endsWith("-review");
  announce(previewing ? "Preparing preview…" : "Exporting course…");
  try {
    const response = await fetch(`/${action}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(project)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The course could not be built.");
    if (previewing) {
      announce(authorReview ? "Author Review preview is ready. This is a QA copy, not a learner export." : "Preview is ready.", "success", result.url);
    } else {
      dirty = false;
      announce(`${authorReview ? "QA copy" : "Course"} exported to ${result.destination}\nOpen ${result.file} in a browser. ${authorReview ? "Do not distribute this copy to learners." : ""}`, "success");
    }
  } catch (error) {
    announce(error.message || "The course could not be built.", "error");
  } finally {
    busy = false;
    editing.inert = false;
    updateToolbar();
    if (previewing && !$("#preview-link").hidden) $("#preview-link").focus();
    else $(`#${action}`).focus();
  }
}

$("#add-lesson").addEventListener("click", () => {
  const unit = lesson();
  project.lessons.push(unit);
  changed();
  choose(unit.cards[0].id, true);
});
$("#open-draft").addEventListener("click", () => {
  if (!dirty || confirm("Open another draft and discard unsaved edits?")) $("#draft-file").click();
});
$("#save-draft").addEventListener("click", () => {
  const objectUrl = URL.createObjectURL(new Blob([JSON.stringify(project)], { type: "application/json" }));
  const download = element("a", { href: objectUrl, download: "builder-draft.json", hidden: "" });
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  announce("Draft download started.", "success");
});
$("#draft-file").addEventListener("change", async event => {
  const [file] = event.target.files;
  event.target.value = "";
  if (!file) return;
  try {
    if (file.size > 48 * 1024 * 1024) throw new Error("The draft is too large to open.");
    const draft = JSON.parse(await file.text());
    if (!draftLooksValid(draft)) throw new Error("Choose a builder-draft.json file from Course Builder.");
    project = draft;
    selected = project.lessons[0].cards[0].id;
    dirty = false;
    render();
    announce("Draft opened.", "success");
  } catch (error) {
    announce(error.message, "error");
  }
});
$("#preview").addEventListener("click", () => request("preview"));
$("#preview-review").addEventListener("click", () => request("preview-review"));
$("#export").addEventListener("click", () => request("export"));
$("#export-review").addEventListener("click", () => request("export-review"));
window.addEventListener("beforeunload", event => {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = true;
});
render();
