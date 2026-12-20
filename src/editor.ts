import { EditorState, StateEffect, StateField, Text } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";
import { getFrontMatterInfo } from "obsidian";
import { firstHeadings, matches, matchesTitle } from "./headings.ts";

export interface InlineText {
  title: string;
  subtitle: string;
  clippedTitle: string;
}

export const noInlineText: InlineText = { title: "", subtitle: "", clippedTitle: "" };
export const setInlineText = StateEffect.define<InlineText>();
const hiddenLine = Decoration.line({ class: "hide-page-title-line" });
const parsedDocuments = new WeakMap<Text, ReturnType<typeof getHeadings>>();

export function getHeadings(source: string) {
  const { contentStart } = getFrontMatterInfo(source);
  const lineOffset = source.slice(0, contentStart).split("\n").length - 1;
  return firstHeadings(source.slice(contentStart), lineOffset);
}

function decorate(state: EditorState, inline: InlineText) {
  if (!inline.title && !inline.subtitle) return Decoration.none;
  let headings = parsedDocuments.get(state.doc);
  if (!headings) {
    headings = getHeadings(state.doc.toString());
    parsedDocuments.set(state.doc, headings);
  }

  const lines = [];
  for (const [level, heading] of headings) {
    const duplicate = level === 1
      ? matchesTitle(heading.text, inline.title, inline.clippedTitle)
      : matches(heading.text, inline.subtitle);
    if (!duplicate) continue;
    for (let number = heading.start + 1; number <= heading.end; number++) {
      lines.push(hiddenLine.range(state.doc.line(number).from));
    }
  }
  return Decoration.set(lines, true);
}

export const headingVisibility = StateField.define({
  create: () => ({ inline: noInlineText, decorations: Decoration.none }),
  update(previous, transaction) {
    const effect = transaction.effects.find((item) => item.is(setInlineText));
    const inline = effect?.value ?? previous.inline;
    if (!effect && !transaction.docChanged) return previous;
    return { inline, decorations: decorate(transaction.state, inline) };
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});
