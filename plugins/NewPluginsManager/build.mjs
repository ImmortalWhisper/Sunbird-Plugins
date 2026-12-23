import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const name = "new-plugins-manager.js";
execFileSync(process.execPath, ["--check", name], { stdio: "inherit" });
execFileSync(process.execPath, ["--test"], { stdio: "inherit" });
const code = readFileSync(name);
const hash = createHash("sha256").update(code).digest("hex");
mkdirSync("dist", { recursive: true });
writeFileSync("dist/" + name, code);
writeFileSync("dist/SHA256SUMS", hash + "  " + name + "\n");
console.log(name, hash);
