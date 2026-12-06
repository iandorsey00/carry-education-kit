import { readFile } from "node:fs/promises";
import { packageFile } from "../toolkit/package.mjs";

const supportedOperand = value => Number.isInteger(value) && value >= 0 && value <= 9999;

export async function guidedAddition(root, block, id, localization) {
  const { ui, attr } = localization;
  if (block.widget !== "carry.cls" || block.version !== 1) return "";

  const { file } = await packageFile(root, block.config);
  const lesson = JSON.parse(await readFile(file, "utf8"));
  const { practice } = lesson;
  if (lesson.spec !== "carry.lesson/v1" || practice?.engine !== "long-addition" ||
      practice.response?.kind !== "digit-grid" || practice.response?.entry !== "number" ||
      practice.response?.traversal !== "guided" || !Array.isArray(practice.problems) ||
      !practice.problems.length || !practice.problems.every(problem =>
        supportedOperand(problem?.givens?.top) && supportedOperand(problem?.givens?.bottom)
      )) return "";

  return practice.problems.map(({ givens: { top, bottom } }, index) => {
    const width = Math.max(String(top).length, String(bottom).length);
    const row = value => String(value).padStart(width + 1, " ").split("").map(digit =>
      `<td>${digit.trim()}</td>`
    ).join("");
    const slots = kind => Array.from({ length: width + 1 }, (_, column) =>
      `<td><input class="addition-digit" type="text" inputmode="numeric" maxlength="1"
      data-slot="${kind}-${column}"${attr("aria-label", "{kind}, place {n} from the right", { kind: [kind], n: width - column + 1 })} disabled hidden></td>`
    ).join("");

    return `<form class="addition" data-top="${top}" data-bottom="${bottom}" aria-labelledby="${id}-${index}" hidden>
  <h3 id="${id}-${index}">${ui("Add {top} and {bottom}", { top, bottom })}</h3>
  <table${attr("aria-label", "Column addition")}>
    <tbody>
      <tr><th scope="row">${ui("Carry")}</th>${slots("Carry")}</tr>
      <tr><th scope="row">${ui("First number")}</th>${row(top)}</tr>
      <tr><th scope="row">${ui("Second number")} <span aria-hidden="true">+</span></th>${row(bottom)}</tr>
      <tr class="addition-sum"><th scope="row">${ui("Sum")}</th>${slots("Sum")}</tr>
    </tbody>
  </table>
  <p class="addition-status" role="status">${ui("Start with the ones column.")}</p>
  <div class="question-actions">
    <button type="submit">${ui("Check")}</button>
    <button class="secondary" type="button" data-addition-hint>${ui("Hint")}</button>
    <button class="secondary" type="reset" hidden>${ui("Try again")}</button>
  </div>
</form>`;
  }).join("\n");
}
