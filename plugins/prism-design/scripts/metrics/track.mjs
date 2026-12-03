#!/usr/bin/env node
// Hook ghi su kien de do nang suat. Goi tu hooks/hooks.json:
//   track.mjs prompt   (UserPromptSubmit)  ghi lenh slash neu co, khong luu noi dung prompt
//   track.mjs tool     (PostToolUse Skill|Task|Agent)  ghi ten skill hoac subagent
//   track.mjs stop     (Stop)  danh dau Claude tra loi xong, dung de tinh gio lam
// Moi lan chay deu so state.yml voi lan truoc va ghi su kien doi trang thai buoc.
// Chi chay trong repo da /prism-design:init. Khong bao gio lam hong phien: loi thi im lang thoat 0.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { currentStep, designerName, findRoot, readState, readStdin, STEP_IDS } from "./lib.mjs";

const kind = process.argv[2];

try {
  if (process.env.PRISM_METRICS === "0") process.exit(0);
  const input = await readStdin();
  const root = findRoot(input.cwd);
  if (!root) process.exit(0);

  const dir = join(root, "docs/sdlc/.metrics");
  mkdirSync(dir, { recursive: true });
  const log = join(dir, "events.jsonl");
  const ts = new Date().toISOString();
  const sid = (input.session_id || "").slice(0, 12);
  const state = readState(root);
  const step = currentStep(state);
  const u = designerName(root, state);
  const out = [];

  // 1. Doi trang thai buoc, so voi anh chup lan truoc
  const lastPath = join(dir, "last-state.json");
  let last = {};
  try { last = JSON.parse(readFileSync(lastPath, "utf8")); } catch {}
  const now = Object.fromEntries(STEP_IDS.map(id => [id, state.steps[id]?.status || "not_started"]));
  for (const id of STEP_IDS) {
    if (last[id] && last[id] !== now[id]) out.push({ ts, sid, u, type: "status", step: id, from: last[id], to: now[id] });
    if (!last[id] && now[id] !== "not_started" && now[id] !== "skipped") out.push({ ts, sid, u, type: "status", step: id, from: null, to: now[id] });
  }
  writeFileSync(lastPath, JSON.stringify(now));

  // 2. Su kien cua hook
  if (kind === "prompt") {
    const m = (input.prompt || "").trim().match(/^\/([\w:.-]+)\s*([\w-]*)/);
    out.push(m ? { ts, sid, u, type: "command", name: m[1], arg: m[2] || null, step } : { ts, sid, u, type: "prompt", step });
  } else if (kind === "tool") {
    const ti = input.tool_input || {};
    const name = ti.skill || ti.subagent_type || ti.command_name;
    if (name) out.push({ ts, sid, u, type: input.tool_name === "Skill" ? "skill" : "agent", name, step });
  } else if (kind === "stop") {
    out.push({ ts, sid, u, type: "stop", step });
  }

  if (out.length) appendFileSync(log, out.map(e => JSON.stringify(e)).join("\n") + "\n");
} catch {}
process.exit(0);
