// The same validator runs in Node tests and the self-contained reader.
export function parsePracticeRecord(data, identity, items) {
  if (data?.format !== "education-progress/1" || data.course !== identity.course ||
      data.revision !== identity.revision || data.signature !== identity.signature ||
      !Array.isArray(data.records) || data.records.length > items.length) {
    throw new Error("Choose a practice record from this exact learning package.");
  }
  const known = new Map(items.map(item => [item.item, item]));
  const imported = new Map();
  for (const entry of data.records) {
    const item = known.get(entry?.item);
    if (!item || imported.has(entry.item) || entry.revision !== item.revision ||
        !["correct", "review", "self-reported", "supported"].includes(entry.result) ||
        typeof entry.at !== "string" || !Number.isFinite(Date.parse(entry.at))) {
      throw new Error("The practice record contains an invalid item.");
    }
    imported.set(entry.item, {
      item: entry.item, revision: entry.revision, result: entry.result, at: entry.at,
      objectives: item.objectives
    });
  }
  return imported;
}
