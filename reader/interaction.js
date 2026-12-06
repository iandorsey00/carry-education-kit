(() => {
  "use strict";

  const cards = [...document.querySelectorAll(".card")];
  const authorReview = document.body?.dataset?.mode === "author-review";
  let currentCard;

  function showCard(moveFocus, id = location.hash.slice(1)) {
    const target = id && document.getElementById(id);
    const card = target?.closest?.(".card") ?? (id ? currentCard : null) ?? cards[0];
    if (!card) return;
    const showAll = authorReview && document.body.dataset.reviewView === "all";
    for (const candidate of cards) candidate.hidden = !showAll && candidate !== card;
    currentCard = card;
    // Arriving at the wrap-up should not leave a long, previously opened
    // navigation or practice drawer above it. Its own review links reopen them.
    if (id === "course-complete") {
      for (const drawerId of ["course-contents", "practice-review"]) {
        const panel = document.getElementById(drawerId);
        if (panel) panel.open = false;
      }
    }
    // Fragment links to a reference must reveal its collapsed drawer before
    // focus and scrolling; backlinks use the same card navigation.
    const drawer = target?.closest?.(".references");
    if (drawer) drawer.open = true;
    if (target?.matches?.("details.review, details.contents")) target.open = true;
    if (moveFocus && (!id || target)) {
      const heading = !target || target.matches(".card") ? card.querySelector("h2") : target;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: "start" });
    }
  }

  showCard(false);
  window.addEventListener("hashchange", () => showCard(true));
  if (authorReview) window.addEventListener("carry-review-view", event => showCard(false, event.detail));
  for (const link of document.querySelectorAll(".citations a, .reference-backlinks a, .completion-actions a")) {
    link.addEventListener("click", event => {
      // A second click on the current fragment still needs to reopen a
      // drawer the learner may have closed in the meantime.
      if (link.hash === location.hash && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        showCard(true);
      }
    });
  }
  document.querySelector(".contents")?.addEventListener("click", event => {
    if (event.target.closest("a")) event.currentTarget.open = false;
  });

  for (const options of document.querySelectorAll("[data-shuffle]")) {
    const labels = [...options.children];
    for (let index = labels.length - 1; index > 0; index--) {
      const swap = Math.floor(Math.random() * (index + 1));
      [labels[index], labels[swap]] = [labels[swap], labels[index]];
    }
    options.append(...labels);
  }

  function normalize(value, policy) {
    const trimmed = value.trim();
    return policy === "trim-ascii-case-insensitive"
      ? trimmed.replace(/[A-Z]/g, letter => letter.toLowerCase())
      : trimmed;
  }

  const records = new Map();
  const forms = [...document.querySelectorAll(".question")];
  for (const drawer of document.querySelectorAll(".references")) {
    drawer.addEventListener("toggle", () => {
      if (!drawer.open) return;
      for (const form of drawer.closest(".card").querySelectorAll(".question")) form.dataset.supported = "true";
    });
  }
  function refreshReview() {
    const summary = document.getElementById("completion-practice-status");
    const outcomes = document.getElementById("completion-results");
    if (summary && outcomes && !authorReview) {
      const ids = new Set(forms.map(form => form.dataset.item));
      const counts = { correct: 0, review: 0, "self-reported": 0, supported: 0 };
      let assessed = 0;
      for (const id of ids) {
        const result = records.get(id)?.result;
        if (result && Object.hasOwn(counts, result)) {
          counts[result]++;
          assessed++;
        }
      }
      uiText(summary, () => t(ids.size === 1 ? "Recorded results: {count} of {total} question." : "Recorded results: {count} of {total} questions.", { count: assessed, total: ids.size }));
      outcomes.replaceChildren();
      for (const [count, label] of [
        [counts.correct, "Answered correctly"], [counts.review, "Review recommended"],
        [counts["self-reported"], "Self-assessed explanation"], [counts.supported, "Practiced with support"],
        [ids.size - assessed, "Not yet assessed"]
      ]) {
        if (!count) continue;
        const item = document.createElement("li");
        uiText(item, () => `${t(label)}: ${count}`);
        outcomes.append(item);
      }
    }
    const list = document.getElementById("review-list");
    if (!list) return;
    list.replaceChildren();
    for (const form of forms) {
      const result = records.get(form.dataset.item);
      const li = document.createElement("li");
      const link = document.createElement("a");
      link.href = `#${form.closest(".card").id}`;
      const label = { correct: "Answered correctly", review: "Review recommended", "self-reported": "Self-assessed explanation", supported: "Practiced with support" };
      uiText(link, () => `${form.querySelector(".prompt-text").textContent} — ${t(result ? label[result.result] : "Not yet assessed")}`);
      li.append(link);
      list.append(li);
    }
  }
  function record(form, result) {
    if (authorReview) return; // Author simulations are never learner practice.
    records.set(form.dataset.item, { item: form.dataset.item, revision: Number(form.dataset.revision), result,
      objectives: form.dataset.objectives.split(" ").filter(Boolean), at: new Date().toISOString() });
    refreshReview();
  }
  refreshReview();
  document.getElementById("save-progress")?.addEventListener("click", () => {
    const data = { format: "education-progress/1", course: document.body.dataset.course,
      revision: Number(document.body.dataset.revision), signature: document.body.dataset.signature, records: [...records.values()] };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.course}-practice.json`;
    a.hidden = true;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.getElementById("completion-save-progress")?.addEventListener("click", () => {
    document.getElementById("save-progress")?.click();
  });
  document.getElementById("download-editable-course")?.addEventListener("click", () => {
    const payload = document.getElementById("editable-course-package");
    if (!payload) return;
    const json = JSON.stringify(JSON.parse(payload.textContent));
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${document.body.dataset.course}-editable.json`;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.getElementById("open-progress")?.addEventListener("change", async event => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    const status = document.getElementById("progress-status");
    try {
      if (file.size > 1024 * 1024) throw new Error("Practice record exceeds 1 MiB.");
      const data = JSON.parse(await file.text());
      const imported = parsePracticeRecord(data, {
        course: document.body.dataset.course, revision: Number(document.body.dataset.revision),
        signature: document.body.dataset.signature
      }, forms.map(form => ({ item: form.dataset.item, revision: Number(form.dataset.revision),
        objectives: form.dataset.objectives.split(" ").filter(Boolean) })));
      records.clear();
      for (const [key, entry] of imported) records.set(key, entry);
      refreshReview();
      uiText(status, () => t("Practice record opened. Review recommendations are available above."));
    } catch (error) { uiText(status, () => errorText(error.message)); }
  });
  document.getElementById("clear-progress")?.addEventListener("click", () => {
    records.clear();
    for (const form of forms) {
      form.reset();
      delete form.dataset.supported;
      for (const part of form.querySelectorAll(".part")) delete part.dataset.assessment;
      for (const answer of form.querySelectorAll(".reference-answer")) answer.hidden = true;
      for (const result of form.querySelectorAll(".result")) uiText(result, () => "");
    }
    refreshReview();
    uiText(document.getElementById("progress-status"), () => t("Practice record cleared from this session."));
  });

  function evaluate(part, form) {
    const { input, accepted, correct, normalization } = part.dataset;
    if (part.dataset.selfAssessment) {
      if (!document.getElementById(input).value.trim()) return "empty";
      part.querySelector(".reference-answer").hidden = false;
      return "compare";
    }
    if (accepted) {
      const value = normalize(document.getElementById(input).value, normalization);
      if (!value) return "empty";
      return JSON.parse(accepted).some(answer => normalize(answer, normalization) === value)
        ? "correct" : "incorrect";
    }
    const selected = new FormData(form).getAll(input);
    if (!selected.length) return "empty";
    const expected = correct.split(" ");
    return selected.length === expected.length && selected.every(value => expected.includes(value))
      ? "correct" : "incorrect";
  }

  function updateResult(part, state) {
    const status = part.querySelector(".result");
    const message = {
      compare: "Compare your answer with the reference and assess the key points.",
      correct: "Correct.",
      incorrect: "Try again.",
      empty: "Enter or select an answer."
    };
    const feedback = ["correct", "incorrect", "compare"].includes(state) && part.dataset.feedback ? ` ${part.dataset.feedback}` : "";
    uiText(status, () => t(message[state] ?? "") + feedback);
    status.dataset.state = state;
  }

  for (const form of document.querySelectorAll(".question")) {
    const parts = [...form.querySelectorAll(".part")];
    form.addEventListener("submit", event => {
      event.preventDefault();
      // A drawer may still be open after clearing a practice record.
      if (form.closest(".card")?.querySelector?.(".references[open]")) form.dataset.supported = "true";
      const states = parts.map(part => evaluate(part, form));
      parts.forEach((part, index) => updateResult(part, states[index]));
      if (states.includes("empty")) return;
      if (states.every(state => state === "correct")) record(form, form.dataset.supported ? "supported" : "correct");
      else record(form, "review");
    });
    form.addEventListener("toggle", event => {
      if (event.target.tagName === "DETAILS" && event.target.open) form.dataset.supported = "true";
    }, true);
    form.addEventListener("click", event => {
      const button = event.target.closest("[data-assess]");
      if (!button) return;
      const states = parts.map(part => {
        if (!part.dataset.selfAssessment) return evaluate(part, form);
        return part.dataset.assessment ?? "review";
      });
      const part = button.closest(".part");
      part.dataset.assessment = button.dataset.assess;
      states[parts.indexOf(part)] = button.dataset.assess;
      record(form, states.every(state => ["correct", "self-reported"].includes(state)) ? "self-reported" : "review");
      uiText(part.querySelector(".result"), () => t(authorReview ? "Test self-assessment completed." : "Self-assessment recorded. You can revisit this question at any time."));
    });
    form.addEventListener("input", event => {
      const field = event.target.name || event.target.id;
      const part = parts.find(candidate => candidate.dataset.input === field);
      if (part) {
        updateResult(part, "");
        delete part.dataset.assessment;
        const answer = part.querySelector(".reference-answer");
        if (answer) answer.hidden = true;
        records.delete(form.dataset.item);
        refreshReview();
      }
    });
  }

  for (const form of document.querySelectorAll(".addition")) {
    const { top, bottom } = form.dataset;
    const width = Math.max(top.length, bottom.length);
    const first = top.padStart(width + 1, "0");
    const second = bottom.padStart(width + 1, "0");
    const status = form.querySelector(".addition-status");
    const check = form.querySelector('[type="submit"]');
    const hint = form.querySelector("[data-addition-hint]");
    const restart = form.querySelector('[type="reset"]');
    const inputs = new Map([...form.querySelectorAll("[data-slot]")].map(input => [input.dataset.slot, input]));
    const steps = [];
    let carry = 0;
    for (let column = width; column > 0; column--) {
      const total = Number(first[column]) + Number(second[column]) + carry;
      const expression = carry ? `${first[column]} + ${second[column]} + ${carry}` : `${first[column]} + ${second[column]}`;
      steps.push({
        input: inputs.get(`Sum-${column}`),
        answer: String(total % 10),
        instruction: column === width ? "Add the ones." : "Add the next column, including any carry.",
        hint: () => t("What is the ones digit of {expression}?", { expression })
      });
      carry = Math.floor(total / 10);
      if (carry && column > 1) {
        steps.push({
          input: inputs.get(`Carry-${column - 1}`),
          answer: String(carry),
          instruction: "Write the carry above the next column.",
          hint: () => t("How many tens are in {expression}?", { expression })
        });
      }
    }
    if (carry) {
      steps.push({
        input: inputs.get("Sum-0"),
        answer: String(carry),
        instruction: "Write the remaining carry at the left of the sum.",
        hint: () => t("Use the tens digit of the leftmost column total.")
      });
    }

    let active = 0;
    function showStep(focus) {
      const step = steps[active];
      check.hidden = hint.hidden = !step;
      restart.hidden = Boolean(step);
      if (!step) {
        uiText(status, () => t("Complete. {top} + {bottom} = {sum}.", { top, bottom, sum: Number(top) + Number(bottom) }));
        if (focus) restart.focus();
        return;
      }
      step.input.disabled = false;
      step.input.hidden = false;
      uiText(status, () => t(step.instruction));
      if (focus) step.input.focus();
    }

    showStep(false);
    form.hidden = false;
    form.addEventListener("submit", event => {
      event.preventDefault();
      const step = steps[active];
      if (!step) return;
      if (step.input.value.trim() !== step.answer) {
        const message = step.input.value.trim() ? "Try that digit again." : "Enter a digit first.";
        uiText(status, () => t(message));
        step.input.setAttribute("aria-invalid", "true");
        step.input.focus();
        step.input.select();
        return;
      }
      step.input.removeAttribute("aria-invalid");
      step.input.readOnly = true;
      active += 1;
      showStep(true);
    });
    form.addEventListener("input", event => event.target.removeAttribute("aria-invalid"));
    hint.addEventListener("click", () => { uiText(status, steps[active]?.hint ?? (() => "")); });
    form.addEventListener("reset", event => {
      event.preventDefault();
      for (const input of inputs.values()) {
        input.value = "";
        input.readOnly = false;
        input.disabled = true;
        input.hidden = true;
        input.removeAttribute("aria-invalid");
      }
      active = 0;
      showStep(true);
    });
  }
})();
