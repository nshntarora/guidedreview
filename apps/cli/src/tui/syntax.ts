import { highlightHunkLines, languageForPath } from "@guided-review/ui/review/highlight";
import type { DiffHunk } from "@guided-review/core";

import { colors } from "./theme";

const syntaxColors = new Map<string, string>([
  ["keyword", colors.keyword],
  ["operator", colors.keyword],
  ["selector-tag", colors.keyword],
  ["subst", colors.keyword],
  ["title", colors.entity],
  ["section", colors.entity],
  ["string", colors.string],
  ["regexp", colors.string],
  ["symbol", colors.string],
  ["link", colors.string],
  ["number", colors.constant],
  ["literal", colors.constant],
  ["type", colors.constant],
  ["built_in", colors.constant],
  ["attribute", colors.constant],
  ["variable", colors.variable],
  ["attr", colors.variable],
  ["template-variable", colors.variable],
  ["name", colors.tag],
  ["tag", colors.tag],
  ["comment", colors.muted],
  ["meta", colors.muted],
  ["quote", colors.muted],
]);

export interface Token {
  start: number;
  color: string;
}

// Read only span boundaries and entity lengths. Display text always comes from the diff.
export function syntaxTokens(fragment: string, prefixLength: number): Token[] {
  const tokens: Token[] = [];
  const stack = [colors.text];
  let start = prefixLength;
  for (const match of fragment.matchAll(
    /<span class="hljs-([\w-]+)[^"]*">|<\/span>|&(?:amp|lt|gt|quot|#x27);|[^<&]+|[<&]/g,
  )) {
    if (match[1]) stack.push(syntaxColors.get(match[1]) ?? stack.at(-1)!);
    else if (match[0] === "</span>") stack.pop();
    else {
      const color = stack.at(-1) ?? colors.text;
      if (tokens.at(-1)?.color !== color) tokens.push({ start, color });
      start += match[0].startsWith("&") ? 1 : match[0].length;
    }
  }
  return tokens;
}

export function highlight(path: string, hunk: DiffHunk) {
  if (process.env.NO_COLOR !== undefined) return [];
  const language = languageForPath(path);
  if (!language || hunk.lines.some((line) => line.content.length > 10000)) return [];
  return highlightHunkLines(hunk, language);
}
