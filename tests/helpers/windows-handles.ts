import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

export async function inspectWindowsHandles(root: string) {
  if (process.platform !== "win32") return;
  const tools = await mkdtemp(join(tmpdir(), "memory-handle-inspection-"));
  try {
    const response = await fetch("https://download.sysinternals.com/files/Handle.zip", { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`Handle download failed: ${response.status}`);
    const archive = join(tools, "Handle.zip");
    await writeFile(archive, Buffer.from(await response.arrayBuffer()));
    const quote = (text: string) => `'${text.replaceAll("'", "''")}'`;
    const script = `$ErrorActionPreference = 'Stop'; Expand-Archive -LiteralPath ${quote(archive)} -DestinationPath ${quote(tools)}; $signature = Get-AuthenticodeSignature -LiteralPath ${quote(join(tools, "handle64.exe"))}; if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Microsoft Corporation') { throw 'Invalid Microsoft Handle signature' }`;
    const extraction = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", timeout: 15000 });
    if (extraction.error || extraction.status !== 0) throw new Error(extraction.stderr || extraction.error?.message || "Handle extraction failed");
    const result = spawnSync(join(tools, "handle64.exe"), ["-accepteula", "-nobanner", basename(root)], { encoding: "utf8", timeout: 10000 });
    if (result.error || ![0, 1].includes(result.status ?? -1)) throw new Error(result.stderr || result.error?.message || "Handle inspection failed");
    console.log(JSON.stringify({ phase: "owned-laya-directory-handles", root, handles: result.stdout.trim() }));
  } finally {
    await rm(tools, { recursive: true, force: true });
  }
}
