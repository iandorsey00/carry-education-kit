import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import MarkdownIt from "markdown-it";
import { packageFile, validatePackage } from "../toolkit/package.mjs";
import { parsePracticeRecord } from "./progress.mjs";
import { guidedAddition } from "./guided-addition.mjs";
import { createEditablePackage } from "./editable-package.mjs";
import { readerUi, readerLanguageScript } from "../i18n/reader-ui.mjs";

const MAX_EMBEDDED_BYTES = 32 * 1024 * 1024;
const MAX_MARKDOWN_BYTES = 1024 * 1024;
const MEDIA_TYPES = new Map([
  [".png", "image/png"], [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"],
  [".gif", "image/gif"], [".webp", "image/webp"], [".avif", "image/avif"],
  [".pdf", "application/pdf"], [".mp3", "audio/mpeg"], [".ogg", "audio/ogg"],
  [".wav", "audio/wav"], [".m4a", "audio/mp4"], [".mp4", "video/mp4"],
  [".webm", "video/webm"], [".vtt", "text/vtt"]
]);
const md = new MarkdownIt({ html: false });
// Keep Markdown tables semantic, but contain the horizontal overflow of wider
// tables so narrow screens can scroll the table without moving the whole card.
md.renderer.rules.table_open = (tokens, index, options, env, renderer) =>
  `<div class="markdown-table" role="region"${env.localization.attr("aria-label", "Table")} tabindex="0">${renderer.renderToken(tokens, index, options)}`;
md.renderer.rules.table_close = (tokens, index, options, env, renderer) =>
  `${renderer.renderToken(tokens, index, options)}</div>\n`;
const [interaction, style] = await Promise.all(
  ["interaction.js", "reader.css"].map(file => readFile(new URL(file, import.meta.url), "utf8"))
);
const learnerScript = `const parsePracticeRecord = ${parsePracticeRecord.toString()};\n${interaction}`;
const escape = md.utils.escapeHtml;
const cardAnchor = id => `card-${id}`;

function safeReference(source, target) {
  try {
    const decoded = decodeURIComponent(target);
    const relative = path.posix.normalize(path.posix.join(path.posix.dirname(source), decoded));
    if (!decoded || /^[a-z][a-z\d+.-]*:/i.test(decoded) || /[\\:#?]/.test(decoded) ||
        decoded.startsWith("/") || relative === ".." || relative.startsWith("../")) return null;
    return relative;
  } catch {
    return null;
  }
}

function createRenderer(root, cardsByDocument, localization) {
  const { ui, attr } = localization;
  const embedded = new Map();
  const renderedPaths = new Set();
  let embeddedBytes = 0;

  async function embed(src) {
    renderedPaths.add(src);
    if (embedded.has(src)) return embedded.get(src);
    const type = MEDIA_TYPES.get(path.extname(src).toLowerCase());
    if (!type) throw new Error(`Unsupported asset type: ${src}`);
    const { file, size } = await packageFile(root, src);
    if (embeddedBytes + size > MAX_EMBEDDED_BYTES) {
      throw new Error("The offline reader can embed up to 32 MiB of media.");
    }
    const payload = await readFile(file);
    const url = `data:${type};base64,${payload.toString("base64")}`;
    embeddedBytes += payload.length;
    embedded.set(src, url);
    return url;
  }

  async function markdown(src, context) {
    renderedPaths.add(src);
    const { file, size } = await packageFile(root, src);
    if (size > MAX_MARKDOWN_BYTES) throw new Error(`Markdown file exceeds 1 MiB: ${src}`);
    const tokens = md.parse(await readFile(file, "utf8"), {});
    if (context?.title && tokens[0]?.tag === "h1" && tokens[1]?.content === context.title) {
      tokens.splice(0, 3);
    }
    // The course title and card title already occupy h1 and h2. Rebase each
    // reading's authored headings to h3, preserving their relative hierarchy
    // even when an author starts with ### or skips a Markdown heading level.
    const headingLevels = [...new Set(tokens
      .filter(token => token.type === "heading_open")
      .map(token => Number(token.tag[1])))].sort((a, b) => a - b);
    const headingTags = new Map(headingLevels.map((level, index) => [`h${level}`, `h${Math.min(6, index + 3)}`]));
    for (const token of tokens) {
      if (token.type === "heading_open" || token.type === "heading_close") {
        token.tag = headingTags.get(token.tag);
      }
    }
    for (const group of tokens) {
      if (!group.children) continue;
      const links = [];
      for (const token of group.children) {
        if (token.type === "link_open") {
          const href = token.attrGet("href");
          const relative = safeReference(src, href);
          const target = cardsByDocument.get(relative);
          const extension = relative && path.extname(relative).toLowerCase();
          const canDownload = extension && extension !== ".vtt" && MEDIA_TYPES.has(extension);
          if (target) token.attrSet("href", `#${target}`);
          else if (canDownload) {
            token.attrSet("href", await embed(relative));
            token.attrSet("download", path.posix.basename(relative));
          } else if (!/^https?:\/\//i.test(href)) {
            token.tag = "span";
            token.attrs = [];
          }
          links.push(token.tag);
        } else if (token.type === "link_close") {
          token.tag = links.pop();
        } else if (token.type === "image") {
          const relative = safeReference(src, token.attrGet("src"));
          if (relative && MEDIA_TYPES.get(path.extname(relative).toLowerCase())?.startsWith("image/")) {
            token.attrSet("src", await embed(relative));
          } else {
            token.type = "text";
            token.content = md.renderer.renderInlineAsText(token.children, md.options, {});
          }
        }
      }
    }
    const content = md.renderer.render(tokens, md.options, { localization });
    if (!context) return content;
    const target = cardsByDocument.get(src);
    const anchor = target === context.anchor ? ` id="${target}" tabindex="-1"` : "";
    return `<div class="reading"${anchor}>${content}</div>`;
  }

  async function media(block, language) {
    const url = await embed(block.src);
    const description = escape(block.description);
    if (block.kind === "image") return `<figure><img src="${url}" alt="${description}"></figure>`;
    if (block.kind === "pdf") {
      return `<p><a class="media-link" href="${url}" download="${escape(path.basename(block.src))}">${description} (PDF)</a></p>`;
    }
    const captions = block.captions
      ? `<track kind="captions" srclang="${escape(language)}" src="${await embed(block.captions)}"${attr("label", "Captions")}>`
      : "";
    return `<figure>
  <figcaption>${description}</figcaption>
  <${block.kind} src="${url}" controls preload="metadata" aria-label="${description}">${captions}</${block.kind}>
  <details><summary>${ui("Transcript")}</summary>${await markdown(block.transcript)}</details>
</figure>`;
  }

  return { markdown, media, renderedPaths };
}

function questionPart(part, id, inline, shuffle, localization) {
  const { ui } = localization;
  const feedback = escape(part.feedback ?? "");
  const hint = part.hint ? `<details><summary>${ui("Hint")}</summary><p>${escape(part.hint)}</p></details>` : "";
  const result = `<p class="result" role="status" id="${id}-result"></p>`;
  if (part.kind === "self-assessment") {
    return {
      control: `<label class="answer-label" for="${id}">${escape(part.label)}</label><textarea id="${id}" rows="4" aria-describedby="${id}-result"></textarea>`,
      attributes: `data-input="${id}" data-self-assessment="true"`,
      notes: `${hint}${result}<div class="reference-answer" hidden><h4>${ui("Reference answer")}</h4><p>${escape(part.referenceAnswer)}</p><ul>${part.criteria.map(criterion => `<li>${escape(criterion)}</li>`).join("")}</ul><p>${ui("Compare your explanation with these criteria.")}</p><button type="button" data-assess="review">${ui("I need more practice")}</button> <button type="button" data-assess="self-reported">${ui("I explained the key points")}</button></div>`,
      feedback
    };
  }
  if (part.kind === "exact-text") {
    const control = `<input type="text" id="${id}" autocomplete="off" spellcheck="false" aria-describedby="${id}-result">`;
    const label = `<label class="${inline ? "sr-only" : "answer-label"}" for="${id}">${escape(part.label)}</label>`;
    return {
      control: label + control,
      attributes: `data-input="${id}" data-normalization="${part.normalization}" data-accepted="${escape(JSON.stringify(part.accepted))}"`,
      notes: hint + result,
      feedback
    };
  }
  const type = part.kind === "single-choice" ? "radio" : "checkbox";
  return {
    control: `<fieldset aria-describedby="${id}-result">
  <legend>${escape(part.label)}</legend>
  <div class="options"${shuffle ? " data-shuffle" : ""}>${part.options.map(option =>
    `<label class="option"><input type="${type}" name="${id}" value="${option.id}"><span>${escape(option.label)}</span></label>`
  ).join("")}</div>
</fieldset>`,
    attributes: `data-input="${id}" data-correct="${part.correct.join(" ")}"`,
    notes: hint + result,
    feedback
  };
}

// References describe a source segment, not a claim invented by the reader.
// Number them in first-use order within each card and collect distinct excerpts
// from the same segment in a single entry, including all citation backlinks.
function cardReferences(cardId, sources, transcripts, localization) {
  const { ui, attr } = localization;
  const entries = new Map();
  function cite(refs, label) {
    const cited = new Set();
    const links = [];
    for (const ref of refs ?? []) {
      const key = JSON.stringify([ref.source, ref.segment]);
      let entry = entries.get(key);
      if (!entry) {
        const number = entries.size + 1;
        entry = { number, id: `reference-${cardId}-${number}`, source: sources.get(ref.source),
          segment: transcripts.get(ref.source).get(ref.segment), quotes: new Set(), backlinks: [] };
        entries.set(key, entry);
      }
      entry.quotes.add(ref.quote);
      if (cited.has(key)) continue;
      cited.add(key);
      const id = `citation-${cardId}-${entry.number}-${entry.backlinks.length + 1}`;
      entry.backlinks.push({ id, label });
      links.push(`<a id="${id}" href="#${entry.id}"${attr("aria-label", "Reference {n}", { n: entry.number })}>[${entry.number}]</a>`);
    }
    return links.length ? ` <sup class="citations">${links.join("")}</sup>` : "";
  }

  function drawer() {
    if (!entries.size) return "";
    const list = [...entries.values()].map(({ number, id, source, segment, quotes, backlinks }) => {
      const time = segment.start == null ? "" : ` · ${segment.start}s${segment.end == null ? "" : `–${segment.end}s`}`;
      let recording = "";
      if (source.url) {
        const url = new URL(source.url);
        if (segment.start != null) url.hash = `t=${segment.start}${segment.end == null ? "" : `,${segment.end}`}`;
        recording = `<a class="reference-source" href="${escape(url.href)}" target="_blank" rel="noopener noreferrer">${ui(segment.start == null ? "Open external source (requires access)" : "Open external source at timestamp (requires access)")}</a>`;
      }
      return `<li id="${id}" tabindex="-1">
  <p class="reference-citation"><cite>${escape(source.title)}</cite>. ${ui("Source revision {revision} · {segment}{time}", { revision: source.revision, segment: segment.id, time })}</p>
  ${[...quotes].map(quote => `<blockquote>${escape(quote)}</blockquote>`).join("")}
  ${recording}
  <div class="reference-backlinks">${backlinks.map(({ id, label }) => `<a href="#${id}"${attr("aria-label", "Return to {label}, reference {n}", { label, n: number })}>${ui("Back to {label}", { label })}</a>`).join("")}</div>
</li>`;
    }).join("\n");
    return `<details class="references"><summary>${ui("References")} <span class="reference-count">(${entries.size})</span></summary><ol>${list}</ol></details>`;
  }
  return { cite, drawer };
}

function question(item, id, shuffle, bankId, citations, localization) {
  const { ui } = localization;
  const parts = item.parts.map((part, index) => {
    const inline = part.kind === "exact-text" && item.prompt.includes(`{{${part.id}}}`);
    return { inline, part, ...questionPart(part, `${id}-${index}`, inline, shuffle, localization) };
  });
  const controls = new Map(parts.map(part => [
    part.part.id,
    part.inline ? part.control : escape(`[${part.part.label}]`)
  ]));
  const prompt = item.prompt.split(/(\{\{[^{}]*\}\})/g).map(segment => {
    const id = segment.startsWith("{{") && segment.endsWith("}}") ? segment.slice(2, -2) : "";
    return controls.get(id) ?? escape(segment);
  }).join("");
  return `<form class="question" data-item="${bankId}/${item.id}" data-revision="${item.revision}" data-objectives="${(item.objectives ?? []).join(" ")}" aria-labelledby="${id}-prompt">
  <p class="prompt" id="${id}-prompt"><span class="prompt-text">${prompt}</span>${citations}</p>
  ${parts.map(part => `<div class="part" ${part.attributes} data-feedback="${part.feedback}">${part.inline ? "" : part.control}${part.notes}</div>`).join("")}
  <div class="question-actions">
    <button type="submit">${ui("Check")}</button>
    ${item.explanationCard ? `<a class="explanation" href="#${cardAnchor(item.explanationCard)}">${ui("Review explanation")}</a>` : ""}
  </div>
</form>`;
}

export async function renderCourse(directory, { authorReview = false } = {}) {
  const root = await realpath(directory);
  const { valid, issues, course, banks, sources, transcripts } = await validatePackage(root);
  if (!valid) throw new Error(issues.join("\n"));
  const localization = readerUi(course.language);
  const { ui, attr, text, marker, locale } = localization;
  const objectiveById = new Map((course.objectives ?? []).map(objective => [objective.id, objective]));
  const cards = course.lessons.flatMap(lesson => lesson.cards.map(card => ({ lesson, card })));
  const documents = new Map();
  for (const [index, { card }] of cards.entries()) {
    for (const [blockIndex, block] of card.blocks.entries()) {
      const source = block.type === "markdown" ? block.src : block.fallback;
      if (source && !documents.has(source)) documents.set(source, `reading-${index}-${blockIndex}`);
    }
  }
  const renderer = createRenderer(root, documents, localization);
  const sections = [];
  for (const [index, { card, lesson }] of cards.entries()) {
    const references = cardReferences(card.id, sources, transcripts, localization);
    const objectives = (card.objectives ?? []).map(id => objectiveById.get(id));
    const objectiveLabel = objectives.length === 1 ? "Learning objective" : "Learning objectives";
    const objectivePanel = objectives.length ? `<aside class="learning-objective"${attr("aria-label", objectiveLabel)}>
  <p class="objective-label">${ui(objectiveLabel)}</p>
  ${objectives.map((objective, i) => `<p>${escape(objective.description)}${objective.priority === "reference" ? ` (${ui("Reference — look up when needed")})` : ""}${references.cite(objective.evidence, objectives.length === 1 ? ["objective"] : ["objective {n}", { n: i + 1 }])}</p>`).join("\n")}
</aside>` : "";
    const blocks = [];
    let questionNumber = 0;
    for (const [blockIndex, block] of card.blocks.entries()) {
      const context = { anchor: `reading-${index}-${blockIndex}`, title: card.title };
      switch (block.type) {
        case "markdown":
          blocks.push(await renderer.markdown(block.src, context));
          break;
        case "media":
          blocks.push(await renderer.media(block, course.language));
          break;
        case "widget": {
          const activity = await guidedAddition(root, block, `activity-${index}-${blockIndex}`, localization);
          const fallback = `<section class="fallback">${await renderer.markdown(block.fallback, context)}</section>`;
          // Keep the reading target available to direct links even when the widget runs.
          blocks.push(activity + fallback);
          break;
        }
        case "questions":
          blocks.push(block.items.map((id, itemIndex) => {
            const item = banks.get(block.bank).get(id);
            return question(item, `q-${index}-${blockIndex}-${itemIndex}`, block.shuffleOptions, block.bank,
              references.cite(item.evidence, ["question {n}", { n: ++questionNumber }]), localization);
          }).join("\n"));
          break;
      }
    }
    const previous = index > 0 ? `<a href="#${cardAnchor(cards[index - 1].card.id)}">${ui("Previous")}</a>` : "";
    const next = index < cards.length - 1
      ? `<a class="primary" href="#${cardAnchor(cards[index + 1].card.id)}">${ui("Next")}</a>`
      : `<a class="primary" href="#course-complete">${ui("Finish course")}</a>`;
    const cardCitations = references.cite(card.evidence, ["card sources"]);
    sections.push(`<article class="card" id="${cardAnchor(card.id)}">
  <header class="card-header">
    <p class="eyebrow">${escape(lesson.title)} <span aria-hidden="true"> / </span> ${ui("{index} of {total}", { index: index + 1, total: cards.length })}</p>
    <h2 tabindex="-1">${escape(card.title)}</h2>
  </header>
  <div class="content">${objectivePanel}${blocks.join("\n")}
  ${cardCitations ? `<p class="card-sources">${ui("Card sources")}${cardCitations}</p>` : ""}
  ${references.drawer()}</div>
  ${previous || next ? `<nav class="card-nav"${attr("aria-label", "Course navigation")}>${previous}${next}</nav>` : ""}
</article>`);
  }
  const toc = `<details class="contents" id="course-contents" tabindex="-1"><summary>${ui("Contents")}</summary>
  <nav${attr("aria-label", "Contents")}><ol>${cards.map(({ card }) =>
    `<li><a href="#${cardAnchor(card.id)}">${escape(card.title)}</a></li>`
  ).join("")}<li><a href="#course-complete">${ui("Course complete")}</a></li></ol></nav>
</details>`;
  const signature = createHash("sha256").update(JSON.stringify(course)).update(sections.join("\n")).digest("hex");
  const questionCount = new Set(cards.flatMap(({ card }) => card.blocks.flatMap(block =>
    block.type === "questions" ? block.items.map(id => `${block.bank}/${id}`) : []))).size;
  const practice = questionCount > 0;
  const review = practice && !authorReview ? `<details class="review" id="practice-review" tabindex="-1"><summary>${ui("Practice and review")}</summary><p>${ui("Results describe this practice session. Open answers use your self-assessment. Revisit difficult questions now or on another day.")}</p><ul id="review-list"></ul><button type="button" id="save-progress">${ui("Save practice record")}</button> <label>${ui("Open practice record")} <span class="file-picker"><span class="file-picker-button" aria-hidden="true">${ui("Choose file")}</span><input type="file" class="native-file" id="open-progress" accept=".json"></span></label> <button type="button" id="clear-progress">${ui("Clear practice record")}</button><p id="progress-status" role="status">${ui("Save a record to continue on another device. Typed answers stay in this page session.")}</p></details>` : "";
  const takeaways = course.completion?.takeaways;
  const objectives = (course.objectives ?? []).filter(objective => objective.priority !== "reference").map(objective => objective.description);
  const recap = takeaways ?? objectives;
  const firstPractice = cards.find(({ card }) => card.blocks.some(block => block.type === "questions"));
  const editablePackage = course.completion?.shareEditablePackage === true
    ? await createEditablePackage(root, course, banks, transcripts, renderer.renderedPaths) : null;
  const completion = `<article class="card completion-card" id="course-complete">
  <header class="card-header completion-header">
    <p class="eyebrow">${ui("Course wrap-up")}</p>
    <div class="completion-mark" aria-hidden="true">✓</div>
    <h2 tabindex="-1">${ui("Course complete")}</h2>
    <p>${ui("You've reached the end of ")}<strong>${escape(course.title)}</strong>${ui(". Well done taking time to learn.")}</p>
    <p class="completion-note">${ui("You can revisit the material at any time.")}</p>
  </header>
  <div class="content">
    ${recap.length ? `<section class="completion-section"><h3>${ui(takeaways ? "Key takeaways" : "Learning objectives to revisit")}</h3><ul class="takeaway-list">${recap.map(text => `<li>${escape(text)}</li>`).join("")}</ul></section>` : ""}
    ${practice ? `<section class="completion-section"><h3>${ui("Practice summary")}</h3>${authorReview
      ? `<p>${ui("Practice results are disabled in Author Review. The learner version displays recorded outcomes here.")}</p>`
      : `<p id="completion-practice-status" role="status">${ui("0 of {total} questions have recorded results.", { total: questionCount })}</p><ul id="completion-results" class="completion-results"></ul><p class="completion-note">${ui("These are practice outcomes, not a final grade. Questions you did not attempt can be revisited later.")}</p>`}</section>` : ""}
    ${editablePackage ? `<section class="completion-section">
      <h3>${ui("Make it your own")}</h3>
      <p>${ui("The author allows you to download an editable copy of the course. Adapt the readings and questions to your needs.")}</p>
      <button type="button" id="download-editable-course">${ui("Download editable course (JSON)")}</button>
      <p class="completion-note">${ui("In Course Builder, choose Learn from a source / Open a package, then Import package JSON. The copy contains course content, answer keys, referenced files and selected source excerpts, not the registered full transcript or unreferenced files. Follow the course rights notice.")}</p>
    </section>` : ""}
    <section class="completion-section">
      <h3>${ui("What's next?")}</h3>
      <p>${ui("Refresh the key concepts or revisit any part of the course whenever you need it.")}</p>
      <div class="completion-actions">
        <a class="completion-link" href="#${cardAnchor(cards[0].card.id)}">${ui("Review key concepts")}</a>
        ${practice ? authorReview
          ? `<a class="completion-link" href="#${cardAnchor(firstPractice.card.id)}">${ui("Inspect practice questions")}</a>`
          : `<a class="completion-link" href="#practice-review">${ui("Revisit practice questions")}</a><button type="button" id="completion-save-progress">${ui("Save practice record")}</button>` : ""}
        <a class="completion-link" href="#course-contents">${ui("Return to contents")}</a>
      </div>
    </section>
  </div>
  <nav class="card-nav"${attr("aria-label", "Course navigation")}><a href="#${cardAnchor(cards.at(-1).card.id)}">${ui("Previous")}</a></nav>
</article>`;
  const authorPanel = authorReview ? `<section class="author-review" id="author-review" tabindex="-1" aria-labelledby="author-review-title">
  <div class="author-review-heading"><h2 id="author-review-title">${ui("Author Review")}</h2>${ui("QA only")}</div>
  <p>${ui("Inspect cards, answers and interactions. This copy is for testing, not for learners. Practice records are disabled.")}</p>
  <label for="review-card">${ui("Jump to card")}</label>
  <select id="review-card">${cards.map(({ card }, index) => `<option value="${cardAnchor(card.id)}">${index + 1}. ${escape(card.title)}</option>`).join("")}<option value="course-complete"${marker("Course complete")}>${text("Course complete")}</option></select>
  <div class="author-actions">
    <button type="button" class="secondary" id="review-view" aria-pressed="false">${ui("View all cards")}</button>
    <button type="button" class="secondary" id="review-answers" aria-pressed="false">${ui("Reveal answer keys")}</button>
    <button type="button" id="review-run">${ui("Run all checks")}</button>
  </div>
  <p id="qa-status" role="status">${ui("Ready. Automated checks cover card navigation, internal links and question scoring. They reset demo responses; review content and visual quality yourself.")}</p>
  <details id="qa-report" hidden><summary>${ui("Check results")}</summary><ul id="qa-results"></ul></details>
</section>` : "";
  const script = readerLanguageScript(locale) + (authorReview ? learnerScript + "\n" + await readFile(new URL("author-review.js", import.meta.url), "utf8") : learnerScript);
  const css = authorReview ? style + "\n" + await readFile(new URL("author-review.css", import.meta.url), "utf8") : style;
  const hash = createHash("sha256").update(script, "utf8").digest("base64");
  return `<!doctype html>
<html lang="${escape(course.language)}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:; media-src data:; base-uri 'none'; form-action 'none'">
<title${authorReview ? ` data-author-title="${escape(course.title)}"` : ""}>${escape(course.title)}${authorReview ? ` · ${text("Author Review")}` : ""}</title>
<style>${css}</style>
<body data-course="${course.id}" data-revision="${course.revision}" data-signature="${signature}"${authorReview ? ' data-mode="author-review" data-review-view="single"' : ""}>
<header class="course-header wrap"><div class="course-heading"><h1>${escape(course.title)}</h1><label class="locale-picker">${ui("Interface language")} <select id="interface-language"><option value="en" lang="en"${locale === "en" ? " selected" : ""}>English</option><option value="zh-CN" lang="zh-CN"${locale === "zh-CN" ? " selected" : ""}>简体中文</option></select></label></div>${authorPanel}${toc}${review}</header>
<main class="wrap">${sections.join("\n")}${completion}</main>
${editablePackage ? `<script type="application/json" id="editable-course-package">${editablePackage.replace(/</g, "\\u003c")}</script>` : ""}
<script>${script}</script>
</body>
</html>
`;
}
