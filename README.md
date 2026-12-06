# Carry Education Kit

[简体中文](README.zh-CN.md)

A local-first toolkit for building courses with Markdown, media, and quizzes and exporting them as standalone HTML lessons that run offline. It includes a browser-based Course Builder, a validator, and a reference reader. An exported lesson needs only a browser.

**[Changelog](CHANGELOG.md)** · [Screenshot capture and browser checks](docs/portfolio/README.md) · [Release process](docs/releasing.md)

The [Education Specification](spec.md) describes portable profiles 0.1 and 0.2. Profile 0.2 adds source-linked learning and open-answer self-assessment. Existing 0.1 packages remain supported. This kit began in the [Carry learning app](https://github.com/iandorsey00/carry) and is now maintained here. [Original architecture assessment](https://github.com/iandorsey00/carry/blob/296d1f4/docs/education-spec-assessment.md)

## What it looks like

**Course Builder** — organize lessons and cards, write questions, mark correct choices, and preview the course.

![Course Builder with a fictional course outline and a single-choice question editor](docs/portfolio/screenshots/01-course-builder.png)

**Offline reader** — study one card at a time, with numbered source citations that open a references drawer.

![Standalone lesson showing learning objectives, reading material, and expanded numbered references](docs/portfolio/screenshots/03-source-linked-reader.png)

<details>
<summary>More screenshots: source workflow, Author Review, and course completion</summary>

**Learn from a source** — prepare a course from a transcript and learning goals.

![Transcript preparation screen with fictional service-team material](docs/portfolio/screenshots/02-learn-from-a-source.png)

**Author Review** — navigate cards, reveal answers, and run automated checks.

![Author Review preview displaying QA controls, check results, and an answer key](docs/portfolio/screenshots/04-author-review.png)

**Course complete** — recap takeaways, review practice results, and optionally download an editable copy.

![Completion screen with takeaways, practice summary, and editable JSON download](docs/portfolio/screenshots/05-course-complete.png)

</details>

All screenshots use fictional demo material.

## English and Simplified Chinese

Both builders and the standalone reader have an **Interface language** selector (English / 简体中文). The builders initially follow the browser language and remember a manual choice on this computer. The course language remains a separate field: choose `zh-CN` for a Simplified Chinese course. Chinese transcript preparation generates localized starter content and a Chinese AI generation request while preserving the original source text.

Offline HTML defaults to the course's language. Learners and authors can switch the interface language at any time without translating authored readings, questions, answers or evidence, losing responses, or changing the practice-record identity. Simplified Chinese controls cover navigation, citations, validation, practice feedback, guided addition, completion, and Author Review. Standard format keys, paths and technical identifiers remain unchanged; browser/OS file dialogs and detailed messages from underlying parsers follow their own language settings. Other unsupported locale tags use English.

Try the [fictional Simplified Chinese library course](examples/library-zh-CN/course.json):

```sh
npm run validate -- examples/library-zh-CN
npm run read -- examples/library-zh-CN library-zh-CN.html
```

<details>
<summary>Simplified Chinese screenshots</summary>

![Simplified Chinese Course Builder with a fictional library room question](docs/portfolio/screenshots/06-chinese-course-builder.png)

![Simplified Chinese standalone reader with learning objectives, table and source references](docs/portfolio/screenshots/07-chinese-course-reader.png)

</details>

For CLI messages, set `CARRY_UI_LANGUAGE=zh-CN` (otherwise the system locale is used). The schema and filenames retain their portable format. [Translation maintenance](i18n/README.md).

Existing exported HTML continues to work independently. Practice records are tied to their matching course export; retain the original HTML when carrying records across toolkit upgrades.

## Learn from existing material

Start the builder, then choose **Learn from a source / Open a package** at <http://127.0.0.1:4176/learn>. Import a transcript, describe what you need to understand, and prepare an editable starter plus an AI generation request. Give that request to an approved assistant, import its package JSON, review the files and export offline HTML. The kit performs local preparation and validation. Authors choose whether to send the downloaded request to an external assistant.

The package editor reopens canonical `course/` folders, preserving external edits and supported widgets. The offline reader includes numbered citations, collapsible references, open-answer reference answers and checklists, a session review list and portable practice records. [Meeting walkthrough](docs/meeting-workflow.md) · [Architecture and educational decisions](docs/design.md)

Carry Education Kit is an independent general-purpose learning toolkit. Carry is a separate mathematics and physics website. Learners and authors can use this kit independently.

## Start the Course Builder

Install Node.js and npm. The kit has been tested with Node.js 24. Open a terminal in the kit's root folder and run:

```sh
npm ci
npm run builder
```

Open [Course Builder](http://127.0.0.1:4176/) while the command runs. It listens only on your computer. The first dependency install normally uses an npm registry. Authoring, validation, and export can then run offline. Press Ctrl+C in the terminal to stop the builder.

1. Open **Course details**. Set the title, language tag such as `en-US` or `zh-CN`, and a license or rights notice. Keep the generated course ID for later revisions.
2. Add lessons and cards in the outline. Add Markdown, local images, PDFs, audio, video, or questions to each card. Audio and video need transcripts, and video also needs WebVTT captions.
3. Add choices, mark the correct answers, and enter a hint and feedback. For introductory learning, use short knowledge checks and progress toward recall or application as appropriate. Place each question on its own card to show one at a time. You can link a question back to the card that explains it.
4. Choose **Preview**, then **Open preview** to read the lesson and try the questions. Choose **Export course** when it is ready.

Optionally enter **Completion takeaways** (one per line) in **Course details**. The final card's **Finish course** button opens a wrap-up with these takeaways, actual recorded practice outcomes and links to revisit the course. Canonical profile 0.2 packages can use `completion.takeaways` in `course.json`; without takeaways, the reader shows learning objectives when available.

Authors can also choose **Allow learners to download an editable course copy** (off by default). This adds a JSON download on the completion screen that can be reopened in the package editor. Review the downloaded copy in Author Review before sharing: it contains referenced course material, used questions and answer keys, and selected source excerpts, rather than the registered full transcript or unrelated files. It is not the canonical author package. The learner copy retains the rights notice and has editable sharing turned off by default for subsequent exports.

By default, each export creates a new folder under `courses/`. To use another location, run `npm run builder -- "/path/to/course-exports"`. Each folder contains:

| File | What to do with it |
| --- | --- |
| `course/` | Keep the editable package, including `course.json`, Markdown readings, any attachments, and a YAML bank when there are questions. |
| `builder-draft.json` | Reopen this in the builder. Use **Save draft** to save unfinished work before exporting. |
| `<course-id>.html` | Give learners this file. It contains the lesson, media, and quiz logic. |

The visual builder opens its own drafts. Use **Learn from a source / Open a package** to reopen canonical packages, including specialized widgets. Changes made directly to an exported source package do not flow back into its builder draft. Review internal materials, media permissions, and the embedded answer key before sharing a draft or export.

For diagrams, render the diagram locally to a supported image such as PNG, then include it with descriptive alternative text. The reader embeds local images in the offline file; it does not execute Mermaid code or fetch remote diagram services.

## Author Review mode

In either builder, choose **Author Review preview** to inspect a course without repeatedly completing its exercises, or **Export QA copy** for a separate offline HTML file ending in `-author-review.html`. Use the card selector, **View all cards**, answer keys, and per-question demo buttons to inspect the course. **Run all checks** exercises the reader's card navigation, internal links, embedded images and blank/correct/incorrect response handling (or open-answer self-assessment). It resets demo responses, reports failures and lists checks that need manual review, such as widget interaction and media playback. Content quality and visual presentation still require author judgment.

Author Review copies are for QA only, not distribution to learners. They do not create, import or export learner practice records. Ordinary previews and exports retain the learner experience. From the command line, use:

```sh
npm run read -- examples/meeting meeting-author-review.html --author-review
```

## Validate and export from source files

Run these commands from the kit root after installing dependencies:

```sh
npm run validate -- examples/astronomy
npm run read -- examples/astronomy astronomy.html
npm test
```

Open `astronomy.html` directly in a browser. Replace `examples/astronomy` with a directory containing `course.json` to build your own package. Choose a new `.html` path for each export. The exporter validates the package and preserves existing output files.

| Example | What it demonstrates |
| --- | --- |
| [Astronomy](examples/astronomy/course.json) | A reading card, embedded audio and a transcript, and a JSON question bank. |
| [Meeting](examples/meeting/course.json) | Source-linked explanations, open recall, an application scenario and reference information. |
| [Recall](examples/recall/course.json) | Typed answers with hints in a reusable YAML question bank. |
| [Guided addition](examples/guided-math/course.json) | An interactive digit grid and a written fallback for other readers. |

For a worked example you can reproduce file by file, see the [authoring walkthrough](spec.md#build-a-course-from-a-markdown-guide). The JSON Schemas for [profile 0.1](schema/profile-0.1.schema.json) and [profile 0.2](schema/profile-0.2.schema.json) are the field references. Course content can be in either language. The builder and reference reader controls support English and Simplified Chinese.
