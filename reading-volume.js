// Daily reading volume derived from existing read records and English story text.
// The record clock is the completion day; clock 0 predates reliable dates.
// This module has no DOM or network side effects, so automation can reuse it.

const dateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

export function dayKey(timestamp) {
  const parts = Object.fromEntries(dateFormat.formatToParts(timestamp).map(part => [part.type, part.value]));
  return parts.year + "-" + parts.month + "-" + parts.day;
}

export function countWords(text) {
  const plain = String(text).replace(/（[^）]*）/g, " ").replace(/[\p{Script=Han}]/gu, " ");
  return plain.match(/[\p{L}\p{N}]+(?:[.'’\-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

function storyText(story) {
  return (story?.paragraphs ?? []).flatMap(paragraph => {
    if (!Array.isArray(paragraph)) return [String(paragraph)];
    return paragraph.map(sentence => Array.isArray(sentence) ? sentence[0] : sentence);
  }).join(" ");
}

export function storyDetails(story) {
  return {
    id: story.id,
    title: story.title || story.topic || story.id,
    topic: story.topic || "",
    words: countWords(storyText(story))
  };
}

function decodeRecords(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  if (raw.version === 1 && raw.records && typeof raw.records === "object" && !Array.isArray(raw.records)) {
    return raw.records;
  }
  return raw;
}

function readStorage(storage, key) {
  try {
    return JSON.parse(storage.getItem(key) || "null");
  } catch {
    return null;
  }
}

function validCompletion(record) {
  return Array.isArray(record) && record.length === 3
    && Number.isSafeInteger(record[0]) && record[0] > 0
    && typeof record[1] === "string" && record[2] === true;
}

export function summarizeVolume(sources, now = Date.now(), storage = globalThis.localStorage) {
  const completions = [];
  let legacyCount = 0;
  for (const source of sources) {
    const stories = new Map((source.stories ?? []).map(story => [story.id, storyDetails(story)]));
    const records = decodeRecords(readStorage(storage, source.recordsKey));
    for (const [field, record] of Object.entries(records)) {
      if (!field.startsWith("read/") || !Array.isArray(record) || record[2] !== true) continue;
      const story = stories.get(field.slice(5));
      if (!story) continue;
      if (record[0] === 0) {
        legacyCount++;
        continue;
      }
      if (!validCompletion(record)) continue;
      completions.push({
        ...story,
        sourceId: source.id,
        completedAt: record[0],
        day: dayKey(record[0])
      });
    }
  }
  completions.sort((left, right) => right.completedAt - left.completedAt);
  const byDay = {};
  for (const item of completions) {
    const day = byDay[item.day] ??= { words: 0, stories: [] };
    day.words += item.words;
    day.stories.push(item);
  }
  const today = dayKey(now);
  return { today, todayWords: byDay[today]?.words ?? 0, byDay, legacyCount, completions };
}
