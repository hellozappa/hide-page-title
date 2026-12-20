import MarkdownIt from "markdown-it";

const markdown = new MarkdownIt();

export interface Heading {
  start: number;
  end: number;
  text: string;
}

export function firstHeadings(source: string, lineOffset = 0): Map<number, Heading> {
  const tokens = markdown.parse(source, {});
  const headings = new Map<number, Heading>();

  for (const [index, token] of tokens.entries()) {
    if (token.type !== "heading_open" || token.level !== 0 || !token.map) continue;
    const level = Number(token.tag.slice(1));
    if ((level !== 1 && level !== 2) || headings.has(level)) continue;

    const text = tokens[index + 1]?.children?.map((child) => {
      if (child.type === "softbreak" || child.type === "hardbreak") return "\n";
      if (child.type === "code_inline" || child.type === "text") return child.content;
      return "";
    }).join("") ?? "";

    headings.set(level, {
      start: token.map[0] + lineOffset,
      end: token.map[1] + lineOffset,
      text,
    });
    if (headings.size === 2) break;
  }

  return headings;
}

export function missingTitleInsertion(source: string, title: string, contentStart: number) {
  const offset = contentStart;
  const body = source.slice(offset);
  if (!title.trim() || firstHeadings(body).has(1)) return null;

  const newline = /\r?\n/.exec(source)?.[0] ?? "\n";
  const prefix = offset > 0 && !/[\n\uFEFF]/.test(source[offset - 1]) ? newline : "";
  const gap = body && !/^\r?\n/.test(body) ? newline : "";
  const literalTitle = title.replace(/[\\`*_[\]<>#&%~=!$]/g, "\\$&");
  return { offset, text: prefix + "# " + literalTitle + newline + gap };
}

export function isExcluded(path: string, folders: string[]): boolean {
  return folders.some((folder) => folder === "/" || path.startsWith(folder + "/"));
}

export function matches(heading: string, inlineText: string): boolean {
  return inlineText.length > 0 && heading === inlineText;
}

export function matchesTitle(heading: string, inlineTitle: string, clippedTitle: string): boolean {
  if (matches(heading, inlineTitle)) return true;
  if (!matches(heading, clippedTitle)) return false;

  // Web Clipper removes these filename characters on macOS.
  const filename = clippedTitle.replace(/[#|^[\]/:]/g, "").trim();
  return matches(filename, inlineTitle);
}
