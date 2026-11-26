import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import { parsePracticeRecord } from "./progress.mjs";

const script = await readFile(new URL("interaction.js", import.meta.url), "utf8");

// A small DOM harness drives the actual session event handlers without a browser.
function session(kind = "self-assessment") {
  function node(dataset = {}) {
    return {
      dataset, handlers: {}, children: [], value: "", textContent: "", hidden: false,
      addEventListener(type, handler) { this.handlers[type] = handler; },
      append(child) { this.children.push(child); },
      replaceChildren() { this.children = []; }
    };
  }
  const result = node();
  const reference = node();
  reference.hidden = true;
  const input = node();
  input.id = "answer";
  const part = node({ input: "answer", feedback: "Explain why the procedure matters.",
    ...(kind === "self-assessment" ? { selfAssessment: "true" } : { accepted: '["13"]', normalization: "trim" }) });
  part.querySelector = selector => ({ ".result": result, ".reference-answer": reference })[selector];
  const form = node({ item: "bank/question", revision: "1", objectives: "explain" });
  form.querySelector = () => ({ textContent: "Explain the procedure" });
  form.querySelectorAll = selector => ({ ".part": [part], ".reference-answer": [reference], ".result": [result] })[selector] ?? [];
  form.closest = () => ({ id: "card-recall" });
  form.reset = () => { input.value = ""; };
  const nodes = Object.fromEntries(["review-list", "save-progress", "open-progress", "clear-progress", "progress-status"].map(id => [id, node()]));
  nodes.answer = input;
  const document = {
    body: node({ course: "meeting", revision: "1", signature: "current" }),
    querySelectorAll(selector) { return selector === ".question" ? [form] : []; },
    querySelector() { return null; },
    getElementById(id) { return nodes[id]; },
    createElement() { return node(); }
  };
  runInNewContext(script, { document, location: { hash: "" }, window: { addEventListener() {} }, parsePracticeRecord, URL, Blob, setTimeout });
  const submit = () => form.handlers.submit({ preventDefault() {} });
  const assess = value => {
    const button = { dataset: { assess: value }, closest: () => part };
    form.handlers.click({ target: { closest: () => button } });
  };
  return { nodes, part, form, input, reference, result, submit, assess };
}

test("open recall requires an answer before reference reveal and records self-assessment", () => {
  const state = session();
  state.submit();
  assert.equal(state.reference.hidden, true);
  assert.match(state.result.textContent, /Enter or select/);
  assert.match(state.nodes["review-list"].children[0].children[0].textContent, /Not yet assessed/);
  state.input.value = "Collect complete information before forwarding.";
  state.submit();
  assert.equal(state.reference.hidden, false);
  assert.match(state.result.textContent, /Compare your answer/);
  state.assess("self-reported");
  assert.match(state.nodes["review-list"].children[0].children[0].textContent, /Self-assessed/);
  state.form.handlers.input({ target: state.input });
  assert.equal(state.reference.hidden, true);
  assert.match(state.nodes["review-list"].children[0].children[0].textContent, /Not yet assessed/);
});

test("deterministic answers show corrective feedback and distinguish supported practice", () => {
  const state = session("exact-text");
  state.input.value = "12";
  state.submit();
  assert.match(state.result.textContent, /Try again.*Explain why/);
  state.input.value = "13";
  state.submit();
  assert.match(state.nodes["review-list"].children[0].children[0].textContent, /Answered correctly/);
  state.form.handlers.toggle({ target: { tagName: "DETAILS", open: true } });
  state.submit();
  assert.match(state.nodes["review-list"].children[0].children[0].textContent, /Practiced with support/);
});

test("clearing a practice session clears responses and self-assessment state", () => {
  const state = session();
  state.input.value = "Explanation";
  state.submit();
  state.assess("self-reported");
  state.nodes["clear-progress"].handlers.click();
  assert.equal(state.input.value, "");
  assert.equal(state.reference.hidden, true);
  assert.equal(state.part.dataset.assessment, undefined);
  assert.match(state.nodes["review-list"].children[0].children[0].textContent, /Not yet assessed/);
});

test("failed practice imports keep the existing review state", async () => {
  const state = session();
  state.input.value = "Explanation";
  state.submit();
  state.assess("self-reported");
  await state.nodes["open-progress"].handlers.change({ target: { files: [{ size: 2, text: async () => "{}" }] } });
  assert.match(state.nodes["progress-status"].textContent, /exact learning package/);
  assert.match(state.nodes["review-list"].children[0].children[0].textContent, /Self-assessed/);
});
