import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

execFileSync(process.execPath, ["--test", "test/viewers.test.mjs"], {stdio:"inherit"});
const file = "whos-watching.js";
const data = readFileSync("src/" + file, "utf8").replace(/\r\n/g, "\n");
mkdirSync("dist", {recursive:true});
writeFileSync("dist/" + file, data);
const hash = createHash("sha256").update(data).digest("hex");
writeFileSync("dist/SHA256SUMS", hash + "  " + file + "\n");
console.log(hash);
