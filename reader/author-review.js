(() => {
  "use strict";
  const $ = selector => document.querySelector(selector);
  const cards = [...document.querySelectorAll(".card")];
  const forms = [...document.querySelectorAll(".question")];
  const selector = $("#review-card");
  const view = $("#review-view");
  const reveal = $("#review-answers");
  const keys = [];
  function make(tag, text, className) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (className) element.className = className;
    return element;
  }
  function makeUi(tag, compute, className) {
    const node = make(tag, null, className);
    uiText(node, typeof compute === "function" ? compute : () => t(compute));
    return node;
  }
  function button(label, action) {
    const element = makeUi("button", label, "secondary");
    element.type = "button";
    element.addEventListener("click", action);
    return element;
  }
  function navigate(id) {
    window.dispatchEvent(new CustomEvent("carry-review-view", { detail: id }));
  }
  function syncSelector() {
    const target = document.getElementById(location.hash.slice(1));
    const card = target?.closest(".card") ?? (document.body.dataset.reviewView === "single" ? cards.find(candidate => !candidate.hidden) : null);
    if (card) selector.value = card.id;
  }
  syncSelector();
  window.addEventListener("hashchange", syncSelector);
  selector.addEventListener("change", () => {
    const hash = "#" + selector.value;
    if (location.hash === hash) window.dispatchEvent(new Event("hashchange"));
    else location.hash = hash;
  });
  view.addEventListener("click", () => {
    const all = document.body.dataset.reviewView !== "all";
    document.body.dataset.reviewView = all ? "all" : "single";
    view.setAttribute("aria-pressed", String(all));
    uiText(view, () => t(all ? "Single-card view" : "View all cards"));
    navigate(selector.value);
  });
  reveal.addEventListener("click", () => {
    const open = keys.some(key => !key.open);
    for (const key of keys) key.open = open;
    reveal.setAttribute("aria-pressed", String(open));
    uiText(reveal, () => t(open ? "Hide answer keys" : "Reveal answer keys"));
  });
  if (!forms.length) reveal.disabled = true;

  for (const card of cards) {
    const back = makeUi("a", "Back to Author Review", "author-back");
    back.href = "#author-review";
    card.querySelector(".card-header").append(back);
  }

  function choices(form, part) {
    return [...form.querySelectorAll('input[type="radio"], input[type="checkbox"]')]
      .filter(input => input.name === part.dataset.input);
  }
  function partsOf(form) { return [...form.querySelectorAll(".part")]; }
  function isSelf(part) { return Boolean(part.dataset.selfAssessment); }
  function correctValues(part) { return part.dataset.correct?.split(" ") ?? []; }
  function wrongValues(form, part) {
    const correct = correctValues(part);
    const wrong = choices(form, part).find(input => !correct.includes(input.value));
    return wrong ? [wrong.value] : correct.length > 1 ? correct.slice(0, 1) : null;
  }
  function canTestWrong(form) {
    return partsOf(form).some(part => !isSelf(part) && (part.dataset.accepted || wrongValues(form, part)));
  }
  function reset(form) {
    form.reset();
    delete form.dataset.supported;
    for (const part of partsOf(form)) {
      delete part.dataset.assessment;
      const result = part.querySelector(".result");
      uiText(result, () => "");
      delete result.dataset.state;
      const reference = part.querySelector(".reference-answer");
      if (reference) reference.hidden = true;
    }
  }
  function simulate(form, variant, verifyAssessment = false) {
    reset(form);
    const expected = [];
    for (const part of partsOf(form)) {
      if (variant === "blank") {
        expected.push("empty");
      } else if (isSelf(part)) {
        document.getElementById(part.dataset.input).value = t("Author review sample response.");
        expected.push("compare");
      } else if (part.dataset.accepted) {
        const accepted = JSON.parse(part.dataset.accepted);
        let value = accepted[0];
        if (variant === "wrong") {
          value = "author-review-incorrect";
          while (accepted.includes(value)) value += "-";
        }
        document.getElementById(part.dataset.input).value = value;
        expected.push(variant === "wrong" ? "incorrect" : "correct");
      } else {
        const wrong = variant === "wrong" ? wrongValues(form, part) : null;
        const selected = wrong ?? correctValues(part);
        for (const input of choices(form, part)) input.checked = selected.includes(input.value);
        expected.push(wrong ? "incorrect" : "correct");
      }
    }
    // The same submit handler that learners use evaluates these demo values.
    form.requestSubmit();
    for (const [index, part] of partsOf(form).entries()) {
      const state = expected[index];
      const result = part.querySelector(".result");
      if (result.dataset.state !== state) throw new Error(`Part ${index + 1}: expected ${state}, got ${result.dataset.state ?? "no result"}.`);
      if (!result.textContent.trim()) throw new Error(`Part ${index + 1}: feedback is missing.`);
      if (state !== "empty" && part.dataset.feedback && !result.textContent.includes(part.dataset.feedback)) {
        throw new Error(`Part ${index + 1}: authored feedback is missing.`);
      }
      if (isSelf(part)) {
        const reference = part.querySelector(".reference-answer");
        if (reference.hidden !== (state === "empty")) throw new Error("Reference answer visibility did not match the response.");
        if (state === "compare" && verifyAssessment) {
          for (const outcome of ["review", "self-reported"]) {
            part.querySelector(`[data-assess="${outcome}"]`).click();
            if (part.dataset.assessment !== outcome) throw new Error("Self-assessment control did not respond.");
          }
        }
      }
    }
    return expected;
  }

  function answerKey(form) {
    const key = make("details", null, "qa-answer-key");
    key.append(makeUi("summary", "Answer key and feedback"));
    const parts = partsOf(form);
    for (const [index, part] of parts.entries()) {
      const section = make("div", null, "qa-key-part");
      if (parts.length > 1) section.append(makeUi("p", () => t("Part {n}", { n: index + 1 }), "qa-key-label"));
      if (isSelf(part)) {
        const reference = part.querySelector(".reference-answer");
        section.append(makeUi("p", "Open answer — compare with the reference and criteria, not a deterministic score.", "qa-key-label"));
        section.append(make("p", reference.querySelector("p").textContent));
        const list = make("ul");
        for (const criterion of reference.querySelectorAll("li")) list.append(make("li", criterion.textContent));
        section.append(list);
      } else {
        const values = part.dataset.accepted ? JSON.parse(part.dataset.accepted) : choices(form, part)
          .filter(input => correctValues(part).includes(input.value)).map(input => input.closest("label").textContent.trim());
        section.append(makeUi("p", values.length > 1 ? "Accepted / correct answers:" : "Correct answer:", "qa-key-label"));
        const list = make("ul");
        for (const value of values) list.append(make("li", value));
        section.append(list);
      }
      const hint = part.querySelector("details p");
      if (hint) section.append(makeUi("p", () => t("Hint: {text}", { text: hint.textContent })));
      if (part.dataset.feedback) section.append(makeUi("p", () => t("Feedback: {text}", { text: part.dataset.feedback })));
      key.append(section);
    }
    return key;
  }

  for (const form of forms) {
    const tools = make("div", null, "qa-question-tools");
    const actions = make("div", null, "author-actions");
    const status = make("p", "", "qa-question-status");
    status.setAttribute("role", "status");
    function run(variant) {
      try {
        const states = simulate(form, variant);
        uiText(status, () => t("Simulated: {states}.", { states: states.map(state => t(state)).join(", ") }));
      } catch (error) { uiText(status, () => t("Check failed: {error}", { error: errorText(error.message) })); }
    }
    actions.append(button(partsOf(form).every(isSelf) ? "Try sample response" : "Try correct", () => run("correct")));
    if (canTestWrong(form)) actions.append(button("Try wrong", () => run("wrong")));
    actions.append(button("Reset demo", () => { reset(form); uiText(status, () => t("Demo reset.")); }));
    const key = answerKey(form);
    keys.push(key);
    key.addEventListener("toggle", () => {
      const all = keys.every(entry => entry.open);
      uiText(reveal, () => t(all ? "Hide answer keys" : "Reveal answer keys"));
      reveal.setAttribute("aria-pressed", String(all));
    });
    tools.append(actions, status, key);
    form.append(tools);
  }

  $("#review-run").addEventListener("click", () => {
    const list = $("#qa-results");
    list.replaceChildren();
    let passed = 0, failed = 0, skipped = 0;
    function labelText(label) { return typeof label === "function" ? label() : t(label); }
    function check(label, action) {
      try { action(); passed++; list.append(makeUi("li", () => t("Pass · {label}", { label: labelText(label) }), "qa-pass")); }
      catch (error) { failed++; list.append(makeUi("li", () => t("Fail · {label}: {error}", { label: labelText(label), error: errorText(error.message) }), "qa-fail")); }
    }
    function skip(label) { skipped++; list.append(makeUi("li", () => t("Manual / skipped · {label}", { label: labelText(label) }))); }
    const previousView = document.body.dataset.reviewView;
    const previousCard = selector.value;
    document.body.dataset.reviewView = "single";
    check("Single-card navigation", () => {
      for (const card of cards) {
        navigate(card.id);
        if (cards.some(candidate => candidate.hidden !== (candidate !== card))) throw new Error(`Card ${card.id} did not navigate correctly.`);
      }
    });
    check("All-card view", () => {
      document.body.dataset.reviewView = "all";
      navigate(previousCard);
      if (cards.some(card => card.hidden)) throw new Error("Not all cards are visible.");
    });
    document.body.dataset.reviewView = previousView;
    navigate(previousCard);
    check("Internal links", () => {
      for (const link of document.querySelectorAll('a[href^="#"]')) {
        const id = link.getAttribute("href").slice(1);
        if (id && !document.getElementById(id)) throw new Error(`Missing target: ${id}`);
      }
    });
    const images = [...document.querySelectorAll(".reading img, figure img")];
    if (images.length) check(() => t("{n} embedded image(s) load", { n: images.length }), () => {
      if (images.some(image => !image.complete || !image.naturalWidth)) throw new Error("An image did not load.");
    });
    for (const [index, form] of forms.entries()) {
      const label = () => `${t("Question {n}", { n: index + 1 })} · ${form.querySelector(".prompt-text").textContent}`;
      const checkLabel = key => () => `${label()} — ${t(key)}`;
      check(checkLabel("blank response"), () => simulate(form, "blank"));
      check(checkLabel(partsOf(form).every(isSelf) ? "sample response and self-assessment" : "correct response"), () => simulate(form, "correct", true));
      if (canTestWrong(form)) check(checkLabel("wrong response"), () => simulate(form, "wrong"));
      else skip(checkLabel("no distinct deterministic wrong response"));
      reset(form);
      uiText(form.querySelector(".qa-question-status"), () => "");
    }
    const widgets = document.querySelectorAll(".addition").length;
    if (widgets) skip(() => t("{n} interactive widget(s): review manually.", { n: widgets }));
    if (document.querySelector("audio, video")) skip("Audio/video playback: review manually.");
    $("#qa-report").hidden = false;
    $("#qa-report").open = failed > 0;
    uiText($("#qa-status"), () => t("{passed} checks passed · {failed} failed · {skipped} manual/skipped. {n} question(s) checked. Visual and content quality still need author review.", { passed, failed, skipped, n: forms.length }));
  });
})();
