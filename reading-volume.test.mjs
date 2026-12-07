import test from "node:test";
import assert from "node:assert/strict";
import { countWords, dayKey, storyDetails, summarizeVolume } from "./reading-volume.js";

const NOW = Date.parse("2026-12-07T13:11:00+08:00");
const TODAY = Date.parse("2026-12-07T10:00:00+08:00");
const YESTERDAY = Date.parse("2026-12-06T23:30:00+08:00");

function storageWith(entries) {
  return {
    getItem(key) {
      return Object.hasOwn(entries, key) ? JSON.stringify(entries[key]) : null;
    }
  };
}

function story(id, words) {
  return { id, title: id, topic: id, paragraphs: [words] };
}

test("英文正文词数包含数字，连写词算一个词，并排除中文夹注", () => {
  assert.equal(countWords("It's a well-known test."), 4);
  assert.equal(countWords("At 7 a.m. we read U.S.A. news."), 7);
  assert.equal(countWords("The orange（橙子）was sweet."), 4);
  assert.equal(countWords("第 3 组读了 2 篇"), 2);
});

test("篇目词数只取英文正文，不取标题和中文译文", () => {
  const details = storyDetails({
    id: "read-01",
    title: "A title with five words",
    topic: "中文主题",
    paragraphs: [[["One two three.", "一二三。"], ["Four.", "四。"]]]
  });
  assert.equal(details.words, 4);
  assert.equal(details.title, "A title with five words");
});

test("北京日期跨日边界正确", () => {
  assert.equal(dayKey(Date.parse("2026-12-06T15:59:59Z")), "2026-12-06");
  assert.equal(dayKey(Date.parse("2026-12-06T16:00:00Z")), "2026-12-07");
});

test("不同阅读套的已读按完成日期累计，今天和昨天分开", () => {
  const sources = [
    {
      id: "screening",
      recordsKey: "screening-records",
      stories: [story("a", "one two three"), story("legacy", "one two three four")]
    },
    {
      id: "reading-01",
      recordsKey: "set-records",
      stories: [story("b", "one two three four five")]
    }
  ];
  const storage = storageWith({
    "screening-records": {
      "read/a": [TODAY, "writer-a", true],
      "read/legacy": [0, "writer-old", true],
      "mark/a/word": [TODAY, "writer-a", 0]
    },
    "set-records": {
      version: 1,
      records: { "read/b": [YESTERDAY, "writer-b", true] }
    }
  });
  const result = summarizeVolume(sources, NOW, storage);
  assert.equal(result.todayWords, 3);
  assert.equal(result.byDay["2026-12-07"].stories.length, 1);
  assert.equal(result.byDay["2026-12-06"].words, 5);
  assert.equal(result.legacyCount, 1);
  assert.equal(result.completions.length, 2);
});

test("取消已读和无效记录不会进入阅读量", () => {
  const sources = [{ id: "screening", recordsKey: "records", stories: [story("a", "one two three")] }];
  const storage = storageWith({
    records: {
      "read/a": [TODAY, "writer-a", false],
      "read/missing": [TODAY, "writer-a", true],
      "active": [TODAY, "writer-a", "a"]
    }
  });
  const result = summarizeVolume(sources, NOW, storage);
  assert.equal(result.todayWords, 0);
  assert.deepEqual(result.byDay, {});
  assert.equal(result.completions.length, 0);
});
