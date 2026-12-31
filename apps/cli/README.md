![Guided Review](https://raw.githubusercontent.com/nshntarora/guidedreview/main/packages/ui/src/assets/icons/icon128.png)

# Guided Review CLI

Review your own code before you open the pull request. Guided Review walks a local branch, commit, or working tree in the browser or terminal as ordered **review units**.

1. Run `npx @guided-review/cli` in a repo.
2. Pick what to compare: branch vs base, uncommitted work, or a single commit.
3. Follow the walkthrough file-by-file, or hit **Structure With AI** to group related changes and add short context. The code comes from the real diff — **you still read it and decide**.

Free, open source, bring your own LLM key. The CLI binds localhost only and talks directly to your AI provider (or uses credentials from a coding agent already on the machine). Guided Review has no product backend.

```bash
npx @guided-review/cli
```

Requires Node.js 22+. The binary is `guidedreview`. `npx guided-review` (unscoped, hyphen) is a different package.

Site and docs: [guidedreview.dev](https://guidedreview.dev) · [CLI](https://guidedreview.dev/docs/cli). For GitHub pull requests, use the [Chrome extension](https://chromewebstore.google.com/detail/pdnnimoajmnjpccboemeomoeomancodd).

- [Why?](#why)
- [Quick start](#quick-start)
- [Usage](#usage)
- [Configuration](#configuration)
- [License](#license)

## Why?

Automated review agents help find bugs and edge cases you missed — useful — but they are not a replacement for you. They lack taste: product context, people, when an abstraction is unnecessary, when to break the rules.

Even with AI today, nothing beats reading the code. GitHub still hands you every changed file in alphabetical order; a raw `git diff` is no better. That was awkward for human-written diffs; for large AI-shaped changes it is actively hostile.

Guided Review uses AI only where it helps: clustering related hunks into a walkable order and adding short summaries you can take or ignore.

The Chrome extension does this on GitHub PRs. This CLI does the same for local work — before you open the PR, or when there is no PR at all.

## Quick start

```bash
npx @guided-review/cli
```

The CLI starts a local server on `127.0.0.1:7182`, prints a short terminal banner (URL, diff, last pull), and opens the browser UI. Override the port with `--port`; `--port 0` picks any free port. Ctrl+C stops the server.

```bash
npx @guided-review/cli --base main --no-open
npx @guided-review/cli --staged --agent claude-code
```

## Terminal review

Run `npx @guided-review/cli --terminal` (or `-t`) in a checkout, including over SSH. Use
`ssh -t` if passing the command directly to SSH. No HTTP listener, browser,
or port forwarding is needed. The browser remains the default.

Press Tab to focus the file tree. Use ↑/↓ to preview files or review
units and Enter to return to the diff. Each • count shows saved comments.
In narrow terminals, Tab opens a jump list. In the diff, use ↑/↓ to read,
←/→ to change files, and `s` to choose a
scope or commit. Press `?` for shortcuts and `q` to quit. Press `r` to reload
after edits. Binary files appear as summaries.

Press `p` to choose credentials from Claude Code, Codex, or Grok on the
remote machine, or supply your own provider key. Settings changes last
for this run. Press `a` to send the diff to the selected provider for
grouping. Switch between files and review units with `f` and `u`.

Press Enter or `c` on the file header or line 1 for a whole-file suggestion.
On other lines, the comment applies to that line. For a range, hold Shift and press ↑/↓
or press `v` and move to the other end on the same side of the diff.
Press Enter to comment on the range. Type your comment and press Enter to save.
Use `m` to jump to a comment, then Enter to edit it. Press `d` or Delete
on a comment or its code line, select the comment to delete, and press Enter
to confirm. Comments and completed
plans share the browser's local session store. Use one interface at a time.

Press `e` to copy the coding-agent prompt to your clipboard. Over SSH, enable
OSC 52 clipboard writes in your local terminal. Press `x` to save plain
Markdown notes to `review.md` or enter another path.

## Usage

The header shows the current branch and the base branch. A dropdown picks the diff:

- **Branch vs base** — committed work since the branch diverged (`git diff <merge-base> HEAD`)
- **Uncommitted** — staged and unstaged work versus `HEAD` (untracked included unless `--no-untracked`)
- **Unstaged** — worktree versus the index only
- **A specific commit** — that commit’s patch

Default scope: the first non-empty of branch, uncommitted, unstaged, then the newest commit. `--staged` starts on index-only uncommitted work. Base resolution: `--base` → `origin/HEAD` → `main` → `master`.

The walkthrough starts one unit per file. **Structure With AI** on the Change summary card is the opt-in LLM call — it groups related files and adds context; it does not review for you. Line notes stay in the running session (no GitHub submit). **Generate Prompt** builds a coding-agent prompt from those notes and copies it — Guided Review does not send it anywhere.

| Flag               | What                                               |
| ------------------ | -------------------------------------------------- |
| `--base <ref>`     | Base branch                                        |
| `--port <n>`       | Listen port (default `7182`)                       |
| `-t`, `--terminal` | Review in an interactive terminal without a server |
| `--no-open`        | Print the URL without opening a browser            |
| `--staged`         | Start on staged changes                            |
| `--no-untracked`   | Skip untracked files                               |
| `--provider <id>`  | `anthropic` \| `openai` \| `grok`                  |
| `--model <id>`     | Provider model id                                  |
| `--agent <id>`     | `claude-code` \| `codex` \| `grok`                 |

Full flag detail and keyboard shortcuts: [CLI](https://guidedreview.dev/docs/cli) · [Keyboard shortcuts](https://guidedreview.dev/docs/keyboard-shortcuts#local-review).

## Configuration

Same providers as the extension: Anthropic, OpenAI, Grok.

Keys resolve in order:

1. `--provider` / `--model` / `--agent` and env (`ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `XAI_API_KEY` or `GROK_API_KEY`)
2. A key saved in `~/.config/guided-review/config.json`
3. A coding agent already on this machine (Claude Code, Codex, or Grok)

No key still walks one unit per file; **Structure With AI** asks for one. In the UI, open **Settings** (`⌘/Ctrl` + `,`) to paste an API key or turn on **Use My Subscription** to use an agent already logged in on the machine. The agent token stays in that agent's store. A saved API key always wins for that machine; flags and env still win for the current run.

## License

Licensed under the [Apache License, Version 2.0](LICENSE).
