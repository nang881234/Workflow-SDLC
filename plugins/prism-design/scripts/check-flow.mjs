#!/usr/bin/env node
// Kiem file Mermaid flowchart trong phase Design cua PRISM.
// Dung: node check-flow.mjs <thu-muc>
//
// Quy uoc node (theo skills/design-user-flow):
//   ([...])  diem vao hoac diem ket thuc
//   [/.../]  thong bao hoac loi
//   {...}    quyet dinh
//   [...]    man hoac thao tac
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "docs/sdlc/02-flow";

// Go nhan ra khoi node de con lai id thuan: A([x]) A[/x/] A{x} A[x] A((x)) -> A
const SHAPES = /([A-Za-z_][\w]*)\s*(\(\[[\s\S]*?\]\)|\[\/[\s\S]*?\/\]|\[\\[\s\S]*?\\\]|\[\[[\s\S]*?\]\]|\(\([\s\S]*?\)\)|\{\{[\s\S]*?\}\}|\[[\s\S]*?\]|\([\s\S]*?\)|\{[\s\S]*?\})/g;
// Cac dang mui ten Mermaid, ke ca -- nhan --> va -->|nhan|
const ARROW = /\s*(?:-{2,}[^->|\n]*-{1,}>|={2,}[^=>|\n]*={1,}>|-{3,}|-{2,}>|={2,}>|-\.[^.\n]*\.->)\s*(?:\|[^|\n]*\|\s*)?/;

const ERROR_RE = /lỗi|error|thất bại|không thành công/i;
const CANCEL_RE = /huỷ|hủy|cancel/i;

const kindOf = (shape) =>
  shape.startsWith("([") ? "end"
  : shape.startsWith("[/") ? "notice"
  : shape.startsWith("{") && !shape.startsWith("{{") ? "decision"
  : "node";
const labelOf = (shape) =>
  shape.replace(/^(\(\[|\[\/|\[\\|\[\[|\(\(|\{\{|\[|\(|\{)/, "")
       .replace(/(\]\)|\/\]|\\\]|\]\]|\)\)|\}\}|\]|\)|\})$/, "");

let blocking = 0, checked = 0;
let list;
try { list = readdirSync(dir).filter(f => f.endsWith(".mmd")).map(f => join(dir, f)); }
catch { console.error(`Khong tim thay thu muc ${dir}`); process.exit(2); }
if (!list.length) { console.error(`Khong co file .mmd nao trong ${dir}`); process.exit(2); }

for (const f of list) {
  // Bo comment truoc, de chu trong comment khong bi tinh la node hay nhan
  const raw = readFileSync(f, "utf8").normalize("NFC").replace(/%%.*$/gm, "");
  const problems = [];
  if (!/^\s*(flowchart|graph)\b/m.test(raw)) problems.push("Thieu khai bao flowchart hoac graph");

  // Loai va nhan cua tung node, lay tu cho khai bao hinh dang
  const kinds = new Map(), labels = [];
  for (const m of raw.matchAll(SHAPES)) {
    kinds.set(m[1], kindOf(m[2]));
    labels.push(labelOf(m[2]));
  }
  // Nhan tren canh: -->|nhan| va -- nhan -->
  for (const m of raw.matchAll(/\|([^|\n]*)\|/g)) labels.push(m[1]);
  for (const m of raw.matchAll(/--\s+([^->|\n]+?)\s+-->/g)) labels.push(m[1]);

  const bare = raw.replace(SHAPES, "$1");
  const declared = new Set(), from = new Set(), to = new Set();
  const outCount = new Map();

  for (let line of bare.split("\n")) {
    line = line.trim();
    if (!line || /^(flowchart|graph|subgraph|end|classDef|class|style|linkStyle|direction)\b/.test(line)) continue;
    const parts = line.split(ARROW);
    if (parts.length > 1) {
      const ids = parts.map(p => (p.trim().match(/^[A-Za-z_][\w]*/) || [])[0]).filter(Boolean);
      for (let i = 0; i < ids.length; i++) {
        declared.add(ids[i]);
        if (i < ids.length - 1) { from.add(ids[i]); outCount.set(ids[i], (outCount.get(ids[i]) || 0) + 1); }
        if (i > 0) to.add(ids[i]);
      }
    } else {
      const id = (line.match(/^[A-Za-z_][\w]*/) || [])[0];
      if (id) declared.add(id);
    }
  }

  for (const n of declared) if (!from.has(n) && !to.has(n)) problems.push(`Node ${n} khong noi voi node nao`);

  for (const [id, kind] of kinds) {
    const out = outCount.get(id) || 0;
    if (kind === "decision" && out < 2)
      problems.push(`Node quyet dinh ${id} chi co ${out} nhanh ra, can it nhat 2`);
    // Node thuong khong co loi ra: chi diem ket thuc ([...]) va thong bao/loi [/.../] duoc phep cut
    if ((kind === "node") && declared.has(id) && to.has(id) && out === 0)
      problems.push(`Node ${id} khong co loi ra va khong phai diem ket thuc (dung ([...]) cho diem ket thuc, [/.../] cho thong bao hoac loi)`);
  }

  if (!labels.some(l => ERROR_RE.test(l))) problems.push("Khong thay nhanh loi nao (nhan node hoac canh can co 'lỗi', 'error' hoac 'thất bại')");
  if (!labels.some(l => CANCEL_RE.test(l))) problems.push("Khong thay nhanh huy nao (nhan node hoac canh can co 'huỷ' hoac 'cancel')");

  checked++;
  if (problems.length) { blocking += problems.length; console.log(`\nCHAN  ${f}`); problems.forEach(p => console.log(`   - ${p}`)); }
  else console.log(`DAT   ${f}`);
}
console.log(`\nTong: ${checked} flow, ${blocking} hang muc chan.`);
process.exit(blocking ? 1 : 0);
