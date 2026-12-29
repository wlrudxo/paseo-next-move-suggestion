import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import { posix, win32 } from "node:path";

type Host = { platform: string; arch: string; home: string; path: string; appData?: string };

function executable(file: string) {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch { return false; }
}

export function findCodex(host: Host = {
  platform: process.platform, arch: process.arch, home: homedir(),
  path: process.env.PATH ?? "", appData: process.env.APPDATA,
}, exists = executable) {
  const windows = host.platform === "win32";
  const path = windows ? win32 : posix;
  const absolute = (dir: string) => windows ? /^[a-z]:[\\/]/i.test(dir) : path.isAbsolute(dir);
  const dirs = host.path.split(path.delimiter).map(d => d.replace(/^"(.*)"$/, "$1"));
  if (windows) {
    if (host.appData) dirs.push(path.join(host.appData, "npm"));
  } else {
    dirs.push(path.join(host.home, ".local", "bin"), path.join(host.home, ".npm-global", "bin"),
      "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin");
  }
  for (const dir of new Set(dirs.filter(absolute))) {
    const file = path.join(dir, windows ? "codex.exe" : "codex");
    if (exists(file)) return file;
    // Never run a shell or interpret a Windows npm shim. Resolve its native binary.
    if (!windows || !["x64", "arm64"].includes(host.arch)) continue;
    const cpu = host.arch === "arm64" ? "aarch64" : "x86_64";
    const target = cpu + "-pc-windows-msvc";
    const npm = path.join(dir, "node_modules", "@openai");
    const cli = path.join(npm, "codex");
    const pkg = "codex-win32-" + host.arch;
    for (const base of [path.join(cli, "node_modules", "@openai", pkg), path.join(npm, pkg), cli]) {
      for (const folder of ["bin", "codex"]) {
        const candidate = path.join(base, "vendor", target, folder, "codex.exe");
        if (exists(candidate)) return candidate;
      }
    }
  }
  throw new Error("Codex CLI not found on the daemon host");
}
