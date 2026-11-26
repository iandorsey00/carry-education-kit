(() => {
  "use strict";

  const cards = [...document.querySelectorAll(".card")];
  let currentCard;

  function showCard(moveFocus) {
    const id = location.hash.slice(1);
    const target = id && document.getElementById(id);
    const card = target?.closest?.(".card") ?? (id ? currentCard : null) ?? cards[0];
    if (!card) return;
    for (const candidate of cards) candidate.hidden = candidate !== card;
    currentCard = card;
    if (moveFocus && (!id || target)) {
      const heading = !target || target.matches(".card") ? card.querySelector("h2") : target;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: "start" });
    }
  }

  showCard(false);
  window.addEventListener("hashchange", () => showCard(true));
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
  function refreshReview() {
    const list = document.getElementById("review-list");
    if (!list) return;
    list.replaceChildren();
    for (const form of forms) {
      const result = records.get(form.dataset.item);
      const li = document.createElement("li");
      const link = document.createElement("a");
      link.href = `#${form.closest(".card").id}`;
      const label = { correct: "Answered correctly", review: "Review recommended", "self-reported": "Self-assessed explanation", supported: "Practiced with support" };
      link.textContent = `${form.querySelector(".prompt").textContent} — ${result ? label[result.result] : "Not yet assessed"}`;
      li.append(link);
      list.append(li);
    }
  }
  function record(form, result) {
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
      status.textContent = "Practice record opened. Review recommendations are available above.";
    } catch (error) { status.textContent = error.message; }
  });
  document.getElementById("clear-progress")?.addEventListener("click", () => {
    records.clear();
    for (const form of forms) {
      form.reset();
      delete form.dataset.supported;
      for (const part of form.querySelectorAll(".part")) delete part.dataset.assessment;
      for (const answer of form.querySelectorAll(".reference-answer")) answer.hidden = true;
      for (const result of form.querySelectorAll(".result")) result.textContent = "";
    }
    refreshReview();
    document.getElementById("progress-status").textContent = "Practice record cleared from this session.";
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
    status.textContent = (message[state] ?? "") + feedback;
    status.dataset.state = state;
  }

  for (const form of document.querySelectorAll(".question")) {
    const parts = [...form.querySelectorAll(".part")];
    form.addEventListener("submit", event => {
      event.preventDefault();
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
      part.querySelector(".result").textContent = "Self-assessment recorded. You can revisit this question at any time.";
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
        hint: `What is the ones digit of ${expression}?`
      });
      carry = Math.floor(total / 10);
      if (carry && column > 1) {
        steps.push({
          input: inputs.get(`Carry-${column - 1}`),
          answer: String(carry),
          instruction: "Write the carry above the next column.",
          hint: `How many tens are in ${expression}?`
        });
      }
    }
    if (carry) {
      steps.push({
        input: inputs.get("Sum-0"),
        answer: String(carry),
        instruction: "Write the remaining carry at the left of the sum.",
        hint: "Use the tens digit of the leftmost column total."
      });
    }

    let active = 0;
    function showStep(focus) {
      const step = steps[active];
      check.hidden = hint.hidden = !step;
      restart.hidden = Boolean(step);
      if (!step) {
        status.textContent = `Complete. ${top} + ${bottom} = ${Number(top) + Number(bottom)}.`;
        if (focus) restart.focus();
        return;
      }
      step.input.disabled = false;
      step.input.hidden = false;
      status.textContent = step.instruction;
      if (focus) step.input.focus();
    }

    showStep(false);
    form.hidden = false;
    form.addEventListener("submit", event => {
      event.preventDefault();
      const step = steps[active];
      if (!step) return;
      if (step.input.value.trim() !== step.answer) {
        status.textContent = step.input.value.trim() ? "Try that digit again." : "Enter a digit first.";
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
    hint.addEventListener("click", () => { status.textContent = steps[active]?.hint ?? ""; });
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
