# Learn from a meeting

Start the kit with `npm run builder`, then choose **Learn from a source / Open a package** or open <http://127.0.0.1:4176/learn>.

The interface language selector is independent of the course language. For a Chinese course, set `zh-CN`: both the starter and generation request will be in Simplified Chinese, while original source quotations remain verbatim.

1. Import a UTF-8 text, Markdown, WebVTT or SRT transcript, or paste its text. Describe what you need to understand or do, give it a title and set the learning language, such as `en` or `zh-CN`.
2. Choose **Prepare editable package**. This creates a valid authoring starter. It contains your goals and normalized transcript. The starter needs authored teaching content before learner distribution.
3. Choose **Save AI generation request**. The downloaded request contains the full transcript, goals, starter and schema. Review it, then give it to an AI assistant approved for that material. This step deliberately puts external transmission under your control. The kit itself makes no AI service requests.
4. Ask the assistant to return the requested JSON object, save it as a `.json` file, and choose **Import package JSON**. The response must use `carry-package-files/1`, with `files` containing entries such as `{"path":"reading/intro.md","text":"Lesson text"}`. Do not include Markdown fences around the JSON. Each entry contains either UTF-8 `text` or `base64` for a binary file.
5. Review the files, explanations, objectives, answer keys and source quotations in the package editor. Change a text file directly using **File contents**, then choose **Validate and preview**. Validation rejects malformed fields, missing references and quotations absent from their source segment. It checks source identity and exact text. Human review determines whether a quotation actually supports a claim or answer.
6. Choose **Export source folder and offline HTML**. Each export creates a new folder in the configured export location, containing `course/`, `package-files.json` and `<course-id>.html`. Keep `course/` as the canonical editable package. Use **Open package folder** to reopen it after editing with other tools. All files, including supported specialized widget configurations and binary attachments, are retained. Import/export uses fresh directories and preserves the original package.
7. Share the HTML after reviewing its contents. Source evidence embeds selected quotations, segment IDs, revisions and supplied times. The full source transcript stays in the canonical author export's `course/` and `package-files.json`; sharing either shares that transcript. Markdown or media deliberately included by the author will also appear in the HTML. Optional HTTPS source links are labeled as external and need access to the original service. Timestamp links use media fragments, whose behavior depends on the destination.

In the reader, numbered citations link to a collapsed **References** section at the bottom of each card. Evidence from the same source segment is grouped into one entry, with distinct verbatim excerpts and return links. Objective, card and question citations retain their respective scope; numbers restart on each card.

For repeated author testing, choose **Author Review preview** in the package editor or **Export QA copy** for an offline review file. Jump directly to cards, reveal answer keys, and use **Run all checks** to exercise navigation and question behavior without saving learner progress. Keep the QA copy private; export the regular learner version for distribution.

The package editor's **Allow learners to download an editable course copy** setting is off by default. If enabled by the author, the completion screen offers an editable learner JSON rather than the canonical source package: it includes referenced course files, used question items and selected evidence excerpts, not the registered full transcript or unrelated files. Download and review this copy in QA before distributing an opted-in HTML export.

The existing Course Builder continues to support its own visual drafts. Use the package editor for canonical packages, source evidence and open-ended exercises. This first package editor exposes text files directly. It provides reliable round trips for content the visual editor cannot represent. Save package JSON regularly and before reloading or replacing a package. Browser autosave and draft recovery are future improvements.

Plain-text paragraphs become stable segment IDs within the imported transcript. WebVTT and SRT cue times are retained as seconds. Plain-text timestamps are preserved as text, without inferred recording times. Existing OCR or transcription output can be imported as text or captions. Recording transcription, OCR, PDF/Office extraction and built-in AI providers are future acquisition options.

## Try the fictional example

```sh
npm run validate -- examples/meeting
npm run read -- examples/meeting /tmp/meeting-review.html
```

On Windows, choose an available output path such as `meeting-review.html`. Exports require a new filename. Open the result in a browser. The example uses selected excerpts from a fictional hour-long service-team meeting, including a Chinese source passage. It asks learners to explain the intake procedure and apply an approval boundary, while leaving changing packing dimensions as reference information. All procedures and names are fictional.

To try the complete import workflow, open `examples/meeting` with **Open package folder**, edit a reading, preview, export, then reopen the exported `course` folder. The lesson should show the edit and retain the original question bank and sources.

CLI transcript preparation is also available. Choose a new output directory with an existing parent.

```sh
npm run learn:prepare -- /path/to/transcript.vtt /path/to/new-review --title "Meeting review" --goals "Explain the procedure and my responsibilities" --language en
```

The command creates an editable starter in `course/`, a transport copy in `package-files.json` and `generation-request.txt`. Completed teaching packages use the existing validation and HTML export commands.

## Practice and follow-up

Attempt an open-answer question in your own words, choose **Check**, compare with its reference answer and criteria, then assess whether you explained the key points. The reader records your self-assessment. Deterministic questions retain their existing evaluation behavior and show corrective feedback after an incorrect attempt too.

Open **Practice and review** for links to questions and their latest session results. Choose **Save practice record** before closing the page. Open that JSON record in the same HTML on another device to restore the review list. Records include course identity, content signature, question revisions, objective IDs, latest outcome and time. Typed answers are excluded. The reader uses no browser storage and sends no progress remotely. **Clear practice record** clears the current page's question responses and results. Downloaded copies remain under your control.

Records from changed learning content are rejected, even if the author forgot to increment its revision. Keep older HTML with its matching records. A result is practice evidence or learner self-report. It does not establish durable mastery. The list supports voluntary targeted review and follow-up on another day. Automatic spaced scheduling and a persistent learner workspace remain future decisions.

## Evaluate it with your own material

Start with one transcript you are authorized to process. Pick two or three important outcomes. Check that the generated package teaches those outcomes, that sources support the answers, and that irrelevant specifications remain available for reference.

Try explaining and applying the procedure immediately, then again after about a day and a week. Record study time, what you recalled, mistakes, and how often you needed the original source. You can compare this with your usual summary workflow using comparable material. This is a personal product evaluation, with differences in material and prior knowledge affecting the results. It does not establish a controlled research result.
