#!/usr/bin/env node
// Gom events.jsonl va state.yml thanh snapshot so lieu cua du an, roi day len Seshat.
//   sync.mjs            (hook SessionEnd) tinh snapshot, sau do tach tien trinh nen de upload
//   sync.mjs --upload   tinh snapshot va upload ngay, in ket qua (dung khi chay tay)
//   sync.mjs --dry      chi tinh snapshot, in ra man hinh
// Bien moi truong:
//   PRISM_METRICS=0                 tat hoan toan
//   PRISM_METRICS_UPLOAD=0          chi ghi snapshot local, khong day len Seshat
//   PRISM_METRICS_PROJECT           project Seshat dich, mac dinh nangnv2/prism-design-productivity
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { designerName, findRoot, readState, readStdin, slugify, STEP_IDS, STEP_SKILL } from "./lib.mjs";

const TARGET = process.env.PRISM_METRICS_PROJECT || "nangnv2/prism-design-productivity";
const CAP_AI = 30 * 60e3;    // tu luc gui prompt toi khi Claude xong, toi da 30 phut
const CAP_HUMAN = 10 * 60e3; // tu luc Claude xong toi prompt ke tiep, toi da 10 phut
const BUILTIN = new Set(["clear", "compact", "help", "config", "model", "cost", "resume", "exit", "login", "logout", "mcp", "memory",
  "init", "status", "doctor", "permissions", "hooks", "agents", "plugin", "plugins", "context", "rewind", "review", "fast", "usage", "add-dir", "ide", "theme", "vim", "bug", "export"]);

const args = new Set(process.argv.slice(2));

function build(root) {
  const state = readState(root);
  const slug = slugify(state.project || root.split("/").pop());
  const logPath = join(root, "docs/sdlc/.metrics/events.jsonl");
  const evs = existsSync(logPath)
    ? readFileSync(logPath, "utf8").split("\n").filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean)
    : [];
  evs.sort((a, b) => a.ts.localeCompare(b.ts));
  const t = e => Date.parse(e.ts);

  // Gio lam theo buoc, tinh tren tung phien
  const active = Object.fromEntries(STEP_IDS.map(id => [id, 0]));
  const bySid = {};
  for (const e of evs) if (e.type !== "status") (bySid[e.sid] ||= []).push(e);
  for (const list of Object.values(bySid)) {
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i], b = list[i + 1];
      const cap = a.type === "stop" ? CAP_HUMAN : CAP_AI;
      if (a.step && active[a.step] !== undefined) active[a.step] += Math.min(Math.max(t(b) - t(a), 0), cap);
    }
  }

  const steps = {};
  for (const id of STEP_IDS) {
    const st = state.steps[id] || {};
    const trans = evs.filter(e => e.type === "status" && e.step === id && e.from);
    const touched = evs.filter(e => e.type !== "status" && (e.step === id || STEP_SKILL[(e.name || "").split(":").pop()] === id));
    const startTs = [trans.find(e => e.to === "in_progress")?.ts, touched[0]?.ts].filter(Boolean).sort()[0] || null;
    const approvedTs = [...trans].reverse().find(e => e.to === "approved")?.ts || null;
    const gates = evs.filter(e => e.type === "command" && /(^|:)gate$/.test(e.name) && (e.arg === id || (!e.arg && e.step === id)));

    // Gio cho: tong thoi gian o needs_review. Neu khong dung needs_review thi lay tu lan gate cuoi toi luc approved.
    let wait = 0, waitKnown = false;
    for (let i = 0; i < trans.length; i++) {
      if (trans[i].to !== "needs_review") continue;
      const nxt = trans[i + 1];
      if (nxt) { wait += t(nxt) - t(trans[i]); waitKnown = true; }
    }
    if (!waitKnown && approvedTs) {
      const lastGate = gates.filter(g => g.ts <= approvedTs).pop();
      if (lastGate) { wait = Date.parse(approvedTs) - t(lastGate); waitKnown = true; }
    }

    const status = st.status || "not_started";
    const approved = status === "approved";
    steps[id] = {
      status,
      start: startTs ? startTs.slice(0, 10) : null,
      end: approved ? (approvedTs ? approvedTs.slice(0, 10) : st.date || null) : null,
      activeHours: active[id] ? +(active[id] / 36e5).toFixed(2) : (touched.length ? 0 : null),
      waitHours: waitKnown ? +(wait / 36e5).toFixed(2) : null,
      gateAttempts: gates.length || null,
      checkErrors: null,
    };
  }

  const count = (rel, ext) => { try { return readdirSync(join(root, rel)).filter(f => f.endsWith(ext) && f.toLowerCase() !== "readme.md").length; } catch { return 0; } };
  const norm = e => e.type === "command" ? e.name : e.name.replace(/^[\w-]+:/, "");
  const usage = evs.filter(e => ["command", "skill", "agent"].includes(e.type) && !(e.type === "command" && BUILTIN.has(e.name)))
    .map(e => ({ d: e.ts.slice(0, 10), u: e.u, p: slug, s: norm(e) }));
  const firstDay = [evs[0]?.ts?.slice(0, 10), ...Object.values(steps).map(s => s.start)].filter(Boolean).sort()[0] || null;

  return {
    schema: 1,
    id: slug,
    name: state.project || slug,
    profile: state.profiles[0] || null,
    profiles: state.profiles,
    designer: designerName(root, state),
    start: firstDay,
    updated: new Date().toISOString(),
    screens: count("docs/sdlc/03-lofi/screens", ".md"),
    flows: count("docs/sdlc/02-flow", ".mmd"),
    steps,
    events: usage,
  };
}

async function upload(root, snap) {
  const { connect } = await import("./seshat.mjs");
  const body = JSON.stringify(snap, null, 1);
  const hash = createHash("sha1").update(JSON.stringify({ ...snap, updated: null })).digest("hex");
  const hashPath = join(root, "docs/sdlc/.metrics/last-upload");
  if (!args.has("--force") && existsSync(hashPath) && readFileSync(hashPath, "utf8") === hash) return "khong doi, bo qua";

  const s = await connect();
  await s.call("seshat_write_project_files", { project: TARGET, files: [{ path: `projects/${snap.id}.json`, content: body }] });
  // Dung lai registry tu danh sach file that tren Seshat, nen khong bi mat du an khi nhieu nguoi cung dong bo
  const listed = await s.call("seshat_list_project_files", { project: TARGET });
  const paths = (Array.isArray(listed) ? listed : listed?.files || []).map(f => typeof f === "string" ? f : f.path || f.name).filter(Boolean);
  const ids = [...new Set(paths.map(p => p.match(/^projects\/([\w-]+)\.json$/)?.[1]).filter(Boolean).concat(snap.id))].sort();
  await s.call("seshat_write_project_files", { project: TARGET, files: [{ path: "registry.json", content: JSON.stringify({ updated: snap.updated, projects: ids }) }] });
  const dep = await s.call("seshat_deploy_project", { project: TARGET });
  writeFileSync(hashPath, hash);
  return `da day projects/${snap.id}.json, deploy ${dep?.jobId || dep?.id || ""}`.trim();
}

const logSync = (root, msg) => { try { writeFileSync(join(root, "docs/sdlc/.metrics/last-sync.log"), `${new Date().toISOString()} ${msg}\n`); } catch {} };

if (process.env.PRISM_METRICS === "0") process.exit(0);

if (args.has("--upload-bg")) {
  // Tien trinh nen do hook SessionEnd tach ra
  const root = process.argv[process.argv.indexOf("--upload-bg") + 1];
  try { logSync(root, await upload(root, build(root))); } catch (e) { logSync(root, "LOI " + e.message); }
  process.exit(0);
}

try {
  const input = args.size ? {} : await readStdin();
  const root = findRoot(input.cwd);
  if (!root) { if (args.size) console.error("Khong tim thay docs/sdlc/state.yml"); process.exit(0); }
  const snap = build(root);
  mkdirSync(join(root, "docs/sdlc/.metrics"), { recursive: true });
  writeFileSync(join(root, "docs/sdlc/.metrics/snapshot.json"), JSON.stringify(snap, null, 1));

  if (args.has("--dry")) { console.log(JSON.stringify(snap, null, 1)); process.exit(0); }
  if (process.env.PRISM_METRICS_UPLOAD === "0") process.exit(0);

  if (args.has("--upload")) {
    console.log(await upload(root, snap));
  } else {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--upload-bg", root], { detached: true, stdio: "ignore" });
    child.unref();
  }
} catch (e) {
  if (args.size) { console.error(e.message); process.exit(1); }
}
