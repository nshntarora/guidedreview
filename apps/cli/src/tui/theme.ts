/// <reference types="vite/client" />
import theme from "@guided-review/ui/theme.css?raw";

// Resolve the shared theme once. ANSI truecolor has no alpha channel.
const palette = new Map<string, string>();
for (const [, name, hex] of theme.matchAll(/--color-([\w-]+):\s*#([\da-f]{6});/gi)) {
  const rgb = hex.match(/../g)!.map((byte) => parseInt(byte, 16));
  palette.set(name, rgb.join(";"));
}

function rgb(name: string) {
  const value = palette.get(name);
  if (!value) throw new Error(`Missing terminal theme color: ${name}`);
  return value;
}

export const colors = {
  background: rgb("background"),
  panel: rgb("surface"),
  raised: rgb("surface-raised"),
  selection: rgb("surface-muted"),
  text: rgb("foreground"),
  muted: rgb("syntax-comment"),
  guide: rgb("border-strong"),
  primary: rgb("primary"),
  note: rgb("warning"),
  added: rgb("diff-add"),
  deleted: rgb("diff-del"),
  keyword: rgb("syntax-keyword"),
  entity: rgb("syntax-entity"),
  string: rgb("syntax-string"),
  variable: rgb("syntax-variable"),
  constant: rgb("syntax-constant"),
  tag: rgb("syntax-tag"),
};
