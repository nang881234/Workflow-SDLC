// Client toi gian goi Seshat MCP qua HTTP (JSON-RPC), khong can dependency.
// Khoa API lay theo thu tu: bien moi truong SESHAT_API_KEY, roi header
// Authorization cua MCP server "omSeshat" trong ~/.claude.json.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const MCP_URL = process.env.SESHAT_MCP_URL || "https://ai-sdlc.onemount.dev/seshat/portal/mcp";

function findAuth() {
  if (process.env.SESHAT_API_KEY) {
    const k = process.env.SESHAT_API_KEY.trim();
    return /^bearer /i.test(k) ? k : `Bearer ${k}`;
  }
  try {
    const cfg = JSON.parse(readFileSync(join(homedir(), ".claude.json"), "utf8"));
    const pools = [cfg.mcpServers, ...Object.values(cfg.projects || {}).map(p => p.mcpServers)];
    for (const pool of pools) {
      for (const [name, srv] of Object.entries(pool || {})) {
        if (/seshat/i.test(name) && srv?.headers?.Authorization) return srv.headers.Authorization;
      }
    }
  } catch {}
  return null;
}

function parseBody(text) {
  // Server co the tra JSON thuan hoac SSE (data: {...})
  const t = text.trim();
  if (t.startsWith("{")) return JSON.parse(t);
  const datas = t.split("\n").filter(l => l.startsWith("data:")).map(l => l.slice(5).trim()).filter(Boolean);
  for (let i = datas.length - 1; i >= 0; i--) {
    try { const j = JSON.parse(datas[i]); if (j.id !== undefined || j.error) return j; } catch {}
  }
  throw new Error("Khong doc duoc phan hoi tu Seshat: " + t.slice(0, 200));
}

export async function connect() {
  const auth = findAuth();
  if (!auth) throw new Error("Thieu SESHAT_API_KEY va khong tim thay MCP omSeshat trong ~/.claude.json");
  let sid = null, id = 0;
  const post = async (msg) => {
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: auth };
    if (sid) headers["mcp-session-id"] = sid;
    const res = await fetch(MCP_URL, { method: "POST", headers, body: JSON.stringify(msg), signal: AbortSignal.timeout(60000) });
    sid = res.headers.get("mcp-session-id") || sid;
    if (!res.ok && res.status !== 202) throw new Error(`Seshat HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return msg.id === undefined ? null : parseBody(await res.text());
  };
  await post({ jsonrpc: "2.0", id: ++id, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "prism-metrics", version: "1" } } });
  await post({ jsonrpc: "2.0", method: "notifications/initialized" });
  const call = async (name, args = {}) => {
    const r = await post({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } });
    if (r.error) throw new Error(`${name}: ${r.error.message}`);
    if (r.result?.isError) throw new Error(`${name}: ${r.result.content?.map(c => c.text).join(" ")}`);
    const txt = r.result?.content?.map(c => c.text).join("") || "";
    try { return JSON.parse(txt); } catch { return txt; }
  };
  return { call };
}

// Ghi file roi deploy. files: [{path, content}]
export async function publish(project, files, { deploy = true } = {}) {
  const s = await connect();
  await s.call("seshat_write_project_files", { project, files });
  return deploy ? s.call("seshat_deploy_project", { project }) : null;
}
