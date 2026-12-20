import test from "node:test";
import assert from "node:assert/strict";
import { firstHeadings, isExcluded, matches, matchesTitle, missingTitleInsertion } from "../src/headings.ts";

test("only the first heading at each level is eligible, independently", () => {
  const result = firstHeadings("# Different\n## Subtitle\n# Title\n## Later\n");
  assert.equal(matches(result.get(1).text, "Title"), false);
  assert.deepEqual(result.get(2), { start: 1, end: 2, text: "Subtitle" });
});

test("ignores examples in fences, blockquotes, and lists", () => {
  const source = "```md\n# Fenced\n```\n> # Quoted\n\n- # Nested\n\n# **Real** ###\n";
  assert.deepEqual(firstHeadings(source).get(1), { start: 7, end: 8, text: "Real" });
});

test("tracks the full setext heading and offsets for frontmatter", () => {
  const result = firstHeadings("Title\n=====\n\nSubtitle\n--------\n", 4);
  assert.deepEqual(result.get(1), { start: 4, end: 6, text: "Title" });
  assert.deepEqual(result.get(2), { start: 7, end: 9, text: "Subtitle" });
});

test("requires a nonempty, case-sensitive exact match", () => {
  assert.equal(matches("Title", "Title"), true);
  assert.equal(matches("Title", "title"), false);
  assert.equal(matches("Title", "Title "), false);
  assert.equal(matches("", ""), false);
});

test("excludes descendants on folder boundaries", () => {
  assert.equal(isExcluded("Archive/2026/Note.md", ["Archive"]), true);
  assert.equal(isExcluded("Archive Copy/Note.md", ["Archive"]), false);
  assert.equal(isExcluded("Archive.md", ["Archive"]), false);
  assert.equal(isExcluded("Note.md", ["/"]), true);
});

test("adds the title before the body when only lower-level headings exist", () => {
  const source = "## Subtitle\n\nBody\n";
  const edit = missingTitleInsertion(source, "My note", 0);
  assert.deepEqual(edit, { offset: 0, text: "# My note\n\n" });
  assert.equal(missingTitleInsertion(edit.text + source, "My note", 0), null);
});

test("leaves existing H1s alone whether or not they match", () => {
  assert.equal(missingTitleInsertion("# My note\n", "My note", 0), null);
  assert.equal(missingTitleInsertion("Body\n\nDifferent title\n===============\n", "My note", 0), null);
});

test("inserts after frontmatter and preserves CRLF, including a closing fence at EOF", () => {
  const frontmatter = "---\r\ntags: []\r\n---";
  const source = frontmatter + "\r\nBody";
  const offset = frontmatter.length + 2;
  assert.deepEqual(missingTitleInsertion(source, "My note", offset), { offset, text: "# My note\r\n\r\n" });
  assert.deepEqual(missingTitleInsertion(frontmatter, "My note", frontmatter.length), {
    offset: frontmatter.length,
    text: "\r\n# My note\r\n",
  });
});

test("keeps the BOM at byte zero and preserves literal Markdown punctuation", () => {
  const title = "[Title] #2: *Stars* &amp;";
  const edit = missingTitleInsertion("\uFEFFBody", title, 1);
  assert.equal(edit.offset, 1);
  assert.equal(firstHeadings(edit.text).get(1).text, title);
});

test("matches a Web Clipper title after filename punctuation is removed", () => {
  assert.equal(matchesTitle("Headline: ‘A quote’", "Headline ‘A quote’", "Headline: ‘A quote’"), true);
  assert.equal(matchesTitle("[Draft] A/B: C #2", "Draft AB C 2", "[Draft] A/B: C #2"), true);
});

test("requires corroborating clip metadata and preserves meaningful differences", () => {
  assert.equal(matchesTitle("Headline: A quote", "Headline A quote", ""), false);
  assert.equal(matchesTitle("Headline: Another quote", "Headline A quote", "Headline: A quote"), false);
  assert.equal(matchesTitle("Headline: A quote", "Headline a quote", "Headline: A quote"), false);
  assert.equal(matchesTitle("Headline: A quote", "", "Headline: A quote"), false);
  assert.equal(matchesTitle("An exact match", "An exact match", ""), true);
});
