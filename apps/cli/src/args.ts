/** ASCII 'G' (71) + 'R' (82). `--port 0` still means “any free port”. */
export const DEFAULT_PORT = 7182;

export interface CliArgs {
  cwd: string;
  base?: string;
  port: number;
  open: boolean;
  terminal: boolean;
  staged: boolean;
  includeUntracked: boolean;
  provider?: string;
  model?: string;
  agent?: string;
  help: boolean;
}

function takeValue(flag: string, argv: string[], index: number): string {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith("-")) {
    throw new Error(`${flag} requires a value. Run guidedreview --help.`);
  }
  return value;
}

export function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    cwd: process.cwd(),
    port: DEFAULT_PORT,
    open: true,
    terminal: false,
    staged: false,
    includeUntracked: true,
    help: false,
  };

  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--help" || token === "-h") {
      args.help = true;
      continue;
    }
    if (token === "--terminal" || token === "-t") {
      args.terminal = true;
      args.open = false;
      continue;
    }
    if (token === "--no-open") {
      args.open = false;
      continue;
    }
    if (token === "--staged") {
      args.staged = true;
      continue;
    }
    if (token === "--no-untracked") {
      args.includeUntracked = false;
      continue;
    }
    if (token === "--base") {
      args.base = takeValue(token, argv, i);
      i += 1;
      continue;
    }
    if (token === "--port") {
      const raw = takeValue(token, argv, i);
      i += 1;
      const port = Number(raw);
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error(`Invalid --port ${raw}. Use an integer 0–65535.`);
      }
      args.port = port;
      continue;
    }
    if (token === "--provider") {
      args.provider = takeValue(token, argv, i);
      i += 1;
      continue;
    }
    if (token === "--model") {
      args.model = takeValue(token, argv, i);
      i += 1;
      continue;
    }
    if (token === "--agent") {
      args.agent = takeValue(token, argv, i);
      i += 1;
      continue;
    }
    // pnpm leaves a trailing `--` when `pnpm review` has no extra args.
    if (token === "--") {
      continue;
    }
    if (token.startsWith("-")) {
      throw new Error(`Unknown flag ${token}. Run guidedreview --help.`);
    }
    positional.push(token);
  }

  if (positional[0]) args.cwd = positional[0];
  return args;
}

export const HELP = `Usage: guidedreview [dir] [options]

Review a local branch, commit, or working tree. Defaults to the browser UI.

  --base <ref>       Base branch (default: origin/HEAD, then main, then master)
  -t, --terminal     Review in the terminal without starting a server
  --port <n>         Listen port (default: ${DEFAULT_PORT})
  --no-open          Print the URL without opening a browser
  --staged           Start on staged (index vs HEAD) changes
  --no-untracked     Skip untracked files
  --provider <id>    anthropic | openai | grok
  --model <id>       Provider model id
  --agent <id>       claude-code | codex | grok (reuse that coding agent's key)
  -h, --help         Show this help
`;
