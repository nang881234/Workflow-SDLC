#!/usr/bin/env node
// Kiem dac ta lo-fi wireframe cua phase Design.
// Dung: node check-lofi.mjs <thu-muc> [--profile docs/sdlc/profiles/x.yml]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Cac tham so: <thu-muc> va --profile <file> (co the lap lai). Profile co the khai bao
// extra_states: [A, B] de bat buoc them trang thai ngoai 4 trang thai chuan.
const args = process.argv.slice(2), pos = [], profiles = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--profile") profiles.push(args[++i]); else pos.push(args[i]);
}
const dir = pos[0] ?? "docs/sdlc/03-lofi/screens";
const extraStates = [];
for (const pf of profiles) {
  let y;
  try { y = readFileSync(pf, "utf8").normalize("NFC"); }
  catch { console.error(`Khong doc duoc profile ${pf}`); process.exit(2); }
  const m = y.match(/^extra_states:\s*\[(.*)\]\s*$/m);
  if (m) extraStates.push(...m[1].split(",").map(x => x.trim()).filter(Boolean));
}
const REQUIRED_SECTIONS = ["## Mục đích", "## Cấu trúc", "## Nội dung", "## Trạng thái", "## Quy tắc tương tác"];
const REQUIRED_STATES = ["Default", "Loading", "Empty", "Error", ...extraStates];
// Khong dung \b quanh "chưa rõ": \b chi nhan ky tu ASCII, nen se khong khop khi sau "rõ" la dau cach
const PLACEHOLDER = /lorem ipsum|\bTBD\b|\bTODO\b|\bxxx\b|chưa rõ/i;

let list;
try { list = readdirSync(dir).filter(f => f.endsWith(".md") && f !== "README.md").map(f => join(dir, f)); }
catch { console.error(`Khong tim thay thu muc ${dir}`); process.exit(2); }
if (!list.length) { console.error(`Khong co file dac ta nao trong ${dir}`); process.exit(2); }

let blocking = 0;
for (const f of list) {
  const src = readFileSync(f, "utf8").normalize("NFC");
  const p = [];
  for (const s of REQUIRED_SECTIONS) if (!src.includes(s)) p.push(`Thieu muc "${s}"`);
  const stateBlock = src.split("## Trạng thái")[1]?.split("\n## ")[0] ?? "";
  for (const s of REQUIRED_STATES) if (!stateBlock.includes(s)) p.push(`Thieu trang thai ${s}`);
  if (PLACEHOLDER.test(src)) p.push("Con noi dung placeholder, lorem hoac TBD");
  if (!/Flow:/.test(src)) p.push("Thieu dong Flow o dau file");

  if (p.length) { blocking += p.length; console.log(`\nCHAN  ${f}`); p.forEach(x => console.log(`   - ${x}`)); }
  else console.log(`DAT   ${f}`);
}
console.log(`\nTong: ${list.length} man, ${blocking} hang muc chan.`);
process.exit(blocking ? 1 : 0);
