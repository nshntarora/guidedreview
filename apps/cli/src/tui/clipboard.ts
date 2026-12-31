import { spawn } from "node:child_process";

function writeClipboard(command: string, args: string[], text: string | Buffer) {
  return new Promise<boolean>((resolve) => {
    const child = spawn(command, args, { stdio: ["pipe", "ignore", "ignore"], timeout: 5000 });
    child.on("error", () => resolve(false));
    child.stdin.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
    child.stdin.end(text);
  });
}

export async function copyPrompt(text: string) {
  const { SSH_CONNECTION, SSH_TTY, WAYLAND_DISPLAY, DISPLAY } = process.env;
  if (!SSH_CONNECTION && !SSH_TTY) {
    if (process.platform === "darwin") {
      if (await writeClipboard("pbcopy", [], text)) return "Prompt copied";
    } else if (process.platform === "win32") {
      if (await writeClipboard("clip.exe", [], Buffer.from(text, "utf16le")))
        return "Prompt copied";
    } else {
      if (WAYLAND_DISPLAY && (await writeClipboard("wl-copy", [], text))) return "Prompt copied";
      if (
        DISPLAY &&
        ((await writeClipboard("xclip", ["-selection", "clipboard"], text)) ||
          (await writeClipboard("xsel", ["--clipboard", "--input"], text)))
      )
        return "Prompt copied";
    }
  }

  // OSC 52 targets the user's terminal across SSH. It has no success acknowledgement.
  const sequence = `\x1b]52;c;${Buffer.from(text).toString("base64")}\x07`;
  process.stdout.write(process.env.TMUX ? `\x1bPtmux;\x1b${sequence}\x1b\\` : sequence);
  return "Clipboard request sent · allow OSC 52 if paste is empty";
}
