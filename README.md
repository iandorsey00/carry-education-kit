# Carry Education Kit

[简体中文](README.zh-CN.md)

A local-first toolkit for building courses with Markdown, media, and quizzes and exporting them as standalone HTML lessons that run offline. It includes a browser-based Course Builder, a validator, and a reference reader. An exported lesson needs only a browser.

The [Education Specification](spec.md) describes portable profiles 0.1 and 0.2. Profile 0.2 adds source-linked learning and open-answer self-assessment. Existing 0.1 packages remain supported. This kit began in the [Carry learning app](https://github.com/iandorsey00/carry) and is now maintained here. [Original architecture assessment](https://github.com/iandorsey00/carry/blob/296d1f4/docs/education-spec-assessment.md)

## Learn from existing material

Start the builder, then choose **Learn from a source / Open a package** at <http://127.0.0.1:4176/learn>. Import a transcript, describe what you need to understand, and prepare an editable starter plus an AI generation request. Give that request to an approved assistant, import its package JSON, review the files and export offline HTML. The kit performs local preparation and validation. Authors choose whether to send the downloaded request to an external assistant.

The package editor reopens canonical `course/` folders, preserving external edits and supported widgets. The offline reader includes source quotations, open-answer reference answers and checklists, a session review list and portable practice records. [Meeting walkthrough](docs/meeting-workflow.md) · [Architecture and educational decisions](docs/design.md)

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
3. Add choices, mark the correct answers, and enter a hint and feedback. Place each question on its own card to show one at a time. You can link a question back to the card that explains it.
4. Choose **Preview**, then **Open preview** to read the lesson and try the questions. Choose **Export course** when it is ready.

By default, each export creates a new folder under `courses/`. To use another location, run `npm run builder -- "/path/to/course-exports"`. Each folder contains:

| File | What to do with it |
| --- | --- |
| `course/` | Keep the editable package, including `course.json`, Markdown readings, any attachments, and a YAML bank when there are questions. |
| `builder-draft.json` | Reopen this in the builder. Use **Save draft** to save unfinished work before exporting. |
| `<course-id>.html` | Give learners this file. It contains the lesson, media, and quiz logic. |

The visual builder opens its own drafts. Use **Learn from a source / Open a package** to reopen canonical packages, including specialized widgets. Changes made directly to an exported source package do not flow back into its builder draft. Review internal materials, media permissions, and the embedded answer key before sharing a draft or export.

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

For a worked example you can reproduce file by file, see the [authoring walkthrough](spec.md#build-a-course-from-a-markdown-guide). The [JSON Schema](schema/profile-0.1.schema.json) is the field reference. Course content can be in either language. The builder and reference reader controls currently use English.
