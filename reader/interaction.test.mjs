import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import { parsePracticeRecord } from "./progress.mjs";
import { translator } from "../i18n/core.mjs";
const t = translator("en");
const uiText = (node, compute) => { if (node) node.textContent = compute(); };
const errorText = message => message;

const script = await readFile(new URL("interaction.js", import.meta.url), "utf8");

// A small DOM harness drives the actual session event handlers without a browser.
function session(kind = "self-assessment", authorReview = false) {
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
  const drawer = node();
  drawer.open = false;
  const card = { id: "card-recall", querySelectorAll: () => [form],
    querySelector: selector => selector === ".references[open]" && drawer.open ? drawer : null };
  drawer.closest = () => card;
  form.closest = () => card;
  form.reset = () => { input.value = ""; };
  const nodes = Object.fromEntries(["review-list", "save-progress", "open-progress", "clear-progress", "progress-status",
    "completion-practice-status", "completion-results"].map(id => [id, node()]));
  nodes.answer = input;
  const document = {
    body: node({ course: "meeting", revision: "1", signature: "current", ...(authorReview ? { mode: "author-review", reviewView: "single" } : {}) }),
    querySelectorAll(selector) { return selector === ".question" ? [form] : selector === ".references" ? [drawer] : []; },
    querySelector() { return null; },
    getElementById(id) { return nodes[id]; },
    createElement() { return node(); }
  };
  runInNewContext(script, { document, location: { hash: "" }, window: { addEventListener() {} }, parsePracticeRecord, t, uiText, errorText, URL, Blob, setTimeout });
  const submit = () => form.handlers.submit({ preventDefault() {} });
  const assess = value => {
    const button = { dataset: { assess: value }, closest: () => part };
    form.handlers.click({ target: { closest: () => button } });
  };
  return { nodes, part, form, input, reference, drawer, result, submit, assess };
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

test("consulting card references counts as supported practice", () => {
  const state = session("exact-text");
  state.drawer.open = true;
  state.drawer.handlers.toggle();
  state.drawer.open = false;
  state.input.value = "13";
  state.submit();
  assert.match(state.nodes["review-list"].children[0].children[0].textContent, /Practiced with support/);
  state.nodes["clear-progress"].handlers.click();
  state.input.value = "13";
  state.submit();
  assert.match(state.nodes["review-list"].children[0].children[0].textContent, /Answered correctly/);
  state.nodes["clear-progress"].handlers.click();
  state.drawer.open = true;
  state.nodes["clear-progress"].handlers.click();
  state.input.value = "13";
  state.submit();
  assert.match(state.nodes["review-list"].children[0].children[0].textContent, /Practiced with support/);
});

test("author review scoring exercises real answer feedback without creating learner practice outcomes", () => {
  const state = session("exact-text", true);
  state.input.value = "13";
  state.submit();
  assert.match(state.result.textContent, /Correct/);
  assert.match(state.nodes["review-list"].children[0].children[0].textContent, /Not yet assessed/);
  const open = session("self-assessment", true);
  open.input.value = "A sample explanation";
  open.submit();
  assert.equal(open.reference.hidden, false);
  open.assess("self-reported");
  assert.match(open.result.textContent, /Test self-assessment completed/);
  assert.match(open.nodes["review-list"].children[0].children[0].textContent, /Not yet assessed/);
});

test("completion summary reflects actual practice results, including unattempted and supported outcomes", () => {
  const state = session("exact-text");
  const summary = state.nodes["completion-practice-status"];
  const outcomes = state.nodes["completion-results"];
  assert.match(summary.textContent, /0 of 1 question/);
  assert.equal(outcomes.children[0].textContent, "Not yet assessed: 1");
  state.input.value = "12";
  state.submit();
  assert.match(summary.textContent, /1 of 1 question/);
  assert.equal(outcomes.children[0].textContent, "Review recommended: 1");
  state.input.value = "13";
  state.submit();
  assert.equal(outcomes.children[0].textContent, "Answered correctly: 1");
  state.form.handlers.toggle({ target: { tagName: "DETAILS", open: true } });
  state.submit();
  assert.equal(outcomes.children[0].textContent, "Practiced with support: 1");
  state.nodes["clear-progress"].handlers.click();
  assert.match(summary.textContent, /0 of 1 question/);
  assert.equal(outcomes.children[0].textContent, "Not yet assessed: 1");
  const open = session();
  open.input.value = "My explanation";
  open.submit();
  open.assess("self-reported");
  assert.equal(open.nodes["completion-results"].children[0].textContent, "Self-assessed explanation: 1");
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

test("reference fragment navigation opens the drawer and returns focus to a citation", () => {
  const handlers = {};
  const card = { hidden: true, querySelectorAll: () => [] };
  const otherCard = { hidden: false };
  const drawer = { open: false, addEventListener() {}, closest: () => card };
  let focused, scrolled;
  function target(id, inDrawer) {
    return {
      closest(selector) { return selector === ".card" ? card : inDrawer ? drawer : null; },
      matches: () => false,
      focus() { focused = id; },
      scrollIntoView() { scrolled = id; }
    };
  }
  const targets = { "reference-card-1": target("reference-card-1", true),
    "citation-card-1-1": target("citation-card-1-1", false) };
  const link = { hash: "#reference-card-1", addEventListener(type, handler) { handlers[type] = handler; } };
  const location = { hash: link.hash };
  const document = {
    querySelectorAll(selector) {
      return { ".card": [otherCard, card], ".references": [drawer],
        ".citations a, .reference-backlinks a, .completion-actions a": [link] }[selector] ?? [];
    },
    querySelector: () => null,
    getElementById: id => targets[id]
  };
  runInNewContext(script, { document, location, window: {
    addEventListener(type, handler) { handlers[type] = handler; }
  }, parsePracticeRecord, t, uiText, errorText, URL, Blob, setTimeout });
  assert.equal(drawer.open, true);
  assert.equal(card.hidden, false);
  assert.equal(otherCard.hidden, true);
  drawer.open = false;
  let prevented = false;
  handlers.click({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(drawer.open, true);
  assert.equal(focused, "reference-card-1");
  assert.equal(scrolled, focused);
  location.hash = "#citation-card-1-1";
  handlers.hashchange();
  assert.equal(focused, "citation-card-1-1");
  assert.equal(scrolled, focused);
});
