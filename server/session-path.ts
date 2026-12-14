import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { sessionPathRpc } from "../shared/rpc";
import { planSessionCandidates, type SessionSearch } from "./session-file";

type Result = RpcOutput<typeof sessionPathRpc>;

const SAFE_AGENT_ID = /^[A-Za-z0-9_-]{1,128}$/;
/** 单次扫描的上限，避免在根目录上意外遍历整个主目录。 */
const MAX_LISTED = 5000;

function emptyResult(provider: string | null, sessionId: string | null): Result {
  return {
    path: null,
    exists: false,
    provider,
    sessionId,
    compressed: false,
    reason: "not-found",
    error: null,
  };
}

function isCompressed(file: string): boolean {
  return /\.(zst|gz|zip)$/i.test(file);
}

/**
 * 在目录里按文件名关键字找会话文件：未压缩的 `.jsonl` 优先，
 * 其次才是 codex 的 `.jsonl.zst` 之类压缩转录。
 */
function listMatchingFiles(dir: string, needle: string, depth: number, budget: { left: number }): string[] {
  if (depth < 0 || budget.left <= 0) return [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const matches: string[] = [];
  const subdirs: string[] = [];
  for (const entry of entries) {
    if (budget.left-- <= 0) break;
    if (entry.isDirectory()) {
      if (depth > 0) subdirs.push(join(dir, entry.name));
      continue;
    }
    if (entry.isFile() && entry.name.includes(needle)) matches.push(join(dir, entry.name));
  }
  for (const subdir of subdirs) matches.push(...listMatchingFiles(subdir, needle, depth - 1, budget));
  return matches;
}

function searchDir(search: SessionSearch, budget: { left: number }): string | null {
  const matches = listMatchingFiles(search.dir, search.needle, search.depth, budget);
  if (matches.length === 0) return null;
  const plain = matches.find((file) => !isCompressed(file));
  return plain ?? matches[0];
}

/**
 * 通过 daemon 的 agent 快照拿到持久化句柄（provider / sessionId / nativeHandle），
 * 再按各服务商的命名规则在本地磁盘上定位会话转录文件。
 */
export async function resolveSessionPath(
  input: RpcInput<typeof sessionPathRpc>,
  context: PluginHandlerContext,
): Promise<Result> {
  const agentId = input.agentId.trim();
  if (!SAFE_AGENT_ID.test(agentId)) {
    return { ...emptyResult(null, null), reason: "invalid-agent", error: `无效的 agent ID：${agentId}` };
  }

  let snapshot;
  try {
    const refreshed = await context.paseo.agents.ref(agentId).refresh();
    snapshot = refreshed?.agent ?? null;
  } catch (error) {
    return {
      ...emptyResult(null, null),
      reason: "error",
      error: error instanceof Error ? error.message : String(error),
    };
  }
  if (!snapshot) {
    return { ...emptyResult(null, null), reason: "no-agent", error: "当前主机中未找到该会话，可能已被归档或删除" };
  }

  const persistence = snapshot.persistence;
  const provider = persistence?.provider ?? snapshot.provider ?? null;
  const sessionId = persistence?.sessionId ?? null;
  if (!persistence || !sessionId) {
    return { ...emptyResult(provider, null), reason: "no-session", error: "该会话还没有写入磁盘的持久化记录" };
  }

  const plan = planSessionCandidates(
    {
      provider: persistence.provider,
      cwd: snapshot.cwd,
      sessionId,
      nativeHandle: persistence.nativeHandle ?? null,
    },
    homedir(),
    join,
  );

  const budget = { left: MAX_LISTED };
  for (const file of plan.exactFiles) {
    if (existsSync(file)) {
      return {
        path: file,
        exists: true,
        provider,
        sessionId,
        compressed: isCompressed(file),
        reason: "ok",
        error: null,
      };
    }
  }
  for (const search of plan.searchDirs) {
    const hit = searchDir(search, budget);
    if (hit) {
      return {
        path: hit,
        exists: true,
        provider,
        sessionId,
        compressed: isCompressed(hit),
        reason: "ok",
        error: null,
      };
    }
  }

  if (plan.unsupported) {
    return {
      ...emptyResult(provider, sessionId),
      reason: "unsupported",
      error: `${provider ?? "该服务商"} 的会话不保存在本地可读文件中`,
    };
  }

  // 规则推导出了候选位置但没命中：把最可信的候选交给调用方，并标记为不存在。
  const fallback = plan.exactFiles[0] ?? null;
  if (fallback) {
    return {
      path: fallback,
      exists: false,
      provider,
      sessionId,
      compressed: isCompressed(fallback),
      reason: "not-found",
      error: "会话文件不存在，已复制推导出的候选路径",
    };
  }

  return {
    ...emptyResult(provider, sessionId),
    reason: "not-found",
    error: "未找到会话文件",
  };
}
