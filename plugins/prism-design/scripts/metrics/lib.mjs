// Ham dung chung cho track.mjs va sync.mjs.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { execSync } from "node:child_process";

export const STEP_IDS = ["intake", "research", "user_flow", "lofi", "ui", "validate", "handoff"];
export const STEP_SKILL = {
  "design-intake": "intake", "design-research": "research", "design-user-flow": "user_flow",
  "design-lofi": "lofi", "design-ui": "ui", "design-usability-test": "validate", "design-handoff": "handoff",
};

// Tim goc repo co docs/sdlc/state.yml, di nguoc tu cwd.
export function findRoot(start) {
  let d = start || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  for (let i = 0; i < 12; i++) {
    if (existsSync(join(d, "docs/sdlc/state.yml"))) return d;
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  return null;
}

const unq = v => (v ?? "").trim().replace(/^["']|["']$/g, "");

// Doc state.yml theo dung dinh dang template, khong can thu vien YAML.
export function readState(root) {
  const txt = readFileSync(join(root, "docs/sdlc/state.yml"), "utf8");
  const top = k => unq(((txt.match(new RegExp(`^${k}:\\s*(.*)$`, "m")) || [])[1] || "").replace(/\s+#.*$/, ""));
  const profiles = (top("product_profiles").match(/\[(.*)\]/)?.[1] || "").split(",").map(unq).filter(Boolean);
  const designer = unq((txt.match(/^\s+product_designer:\s*(.*)$/m) || [])[1]);
  const steps = {};
  for (const m of txt.matchAll(/^\s+(\w+):\s*\{([^}]*)\}/gm)) {
    if (!STEP_IDS.includes(m[1])) continue;
    const o = {};
    for (const kv of m[2].split(",")) {
      const i = kv.indexOf(":");
      if (i > 0) o[kv.slice(0, i).trim()] = unq(kv.slice(i + 1));
    }
    steps[m[1]] = o;
  }
  return { project: top("project"), profiles, designer, steps };
}

export function currentStep(state) {
  for (const s of ["in_progress", "needs_review"]) {
    const hit = STEP_IDS.find(id => state.steps[id]?.status === s);
    if (hit) return hit;
  }
  return STEP_IDS.find(id => !["approved", "skipped"].includes(state.steps[id]?.status)) || null;
}

export function designerName(root, state) {
  if (process.env.PRISM_DESIGNER) return process.env.PRISM_DESIGNER;
  if (state?.designer) return state.designer;
  try { return execSync("git config user.name", { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || "unknown"; }
  catch { return "unknown"; }
}

export const slugify = s => (s || "project").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";

export async function readStdin() {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  try { return JSON.parse(data || "{}"); } catch { return {}; }
}
