/**
 * 纯函数部分：根据 agent 的持久化句柄推导会话转录文件的候选位置。
 * 这里不做任何文件系统访问，方便 `npm test` 直接覆盖推导规则；
 * 真正的存在性检查与目录扫描在 `server/session-path.ts` 中完成。
 */

/** 各服务商在自己的配置目录下保存会话的位置（相对于用户主目录）。 */
export const SESSION_ROOTS = {
  pi: [".pi/agent/sessions"],
  omp: [".omp/agent/sessions"],
  claude: [".claude/projects"],
  codex: [".codex/sessions", ".codex/archived_sessions"],
} as const;

export interface SessionCandidateInput {
  provider: string;
  cwd: string;
  sessionId: string | null;
  /** pi / omp 会把会话文件路径直接写进句柄，其他服务商只放会话 ID。 */
  nativeHandle: string | null;
}

export interface SessionSearch {
  /** 待扫描的目录；`depth` 是还要向下的子目录层数（0 表示只看本层文件）。 */
  dir: string;
  needle: string;
  depth: number;
}

export interface SessionCandidatePlan {
  /** 能直接拼出来的完整文件路径，按可信度排序。 */
  exactFiles: string[];
  /** 需要扫描目录、按文件名关键字匹配的目录。 */
  searchDirs: SessionSearch[];
  /** 该服务商没有可读的本地会话文件（例如 opencode 存在 sqlite 里）。 */
  unsupported: boolean;
}

/** pi / omp 的句柄就是一个绝对路径，其他服务商放的是会话 ID 或插件私有 JSON。 */
export function handleLooksLikePath(value: string | null | undefined): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  if (/^[A-Za-z]:[\\/]/.test(trimmed)) return true;
  if (trimmed.startsWith("\\\\")) return true;
  if (trimmed.startsWith("/")) return true;
  return false;
}

/** Claude Code 用「每个非字母数字字符替换成一个短横线」的方式命名项目目录。 */
export function claudeProjectDirName(cwd: string): string {
  return cwd.replace(/[^A-Za-z0-9]/g, "-");
}

/** pi / omp 用一个首尾各两个短横线的目录名对应工作目录。 */
export function piProjectDirName(cwd: string): string {
  return `--${cwd.replace(/[:\\/]/g, "-")}--`;
}

/** UUIDv7 的时间戳必须落在 UUIDv7 实际启用的时间之后，且不能是未来。 */
const EARLIEST_SESSION_MS = Date.UTC(2020, 0, 1);

/** codex 的会话 ID 是 UUIDv7，前 48 位就是创建时间的毫秒时间戳。 */
export function sessionTimestamp(sessionId: string | null): Date | null {
  if (!sessionId) return null;
  const hex = sessionId.replace(/-/g, "").slice(0, 12);
  if (!/^[0-9a-fA-F]{12}$/.test(hex)) return null;
  const ms = Number.parseInt(hex, 16);
  // UUIDv4 之类的前缀也能解出数字，但会落在荒谬的年份上，这里直接判定为不可用。
  if (!Number.isFinite(ms) || ms < EARLIEST_SESSION_MS || ms > Date.now() + 86_400_000) return null;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * 推导会话文件的候选位置。`home` 是 daemon 所在主机的主目录，
 * `join` 由调用方注入，保证 Windows 与 POSIX 的拼接方式与原生命令一致。
 */
export function planSessionCandidates(
  input: SessionCandidateInput,
  home: string,
  join: (...parts: string[]) => string,
): SessionCandidatePlan {
  const exactFiles: string[] = [];
  const searchDirs: SessionSearch[] = [];
  const provider = input.provider.trim().toLowerCase();
  const sessionId = input.sessionId?.trim() || null;
  const handle = input.nativeHandle?.trim() || null;

  if (handleLooksLikePath(handle)) exactFiles.push(handle!.trim());

  if (!sessionId) return { exactFiles, searchDirs, unsupported: exactFiles.length === 0 };

  if (provider === "claude") {
    const projectDir = join(home, ".claude", "projects", claudeProjectDirName(input.cwd));
    exactFiles.push(join(projectDir, `${sessionId}.jsonl`));
    searchDirs.push({ dir: projectDir, needle: sessionId, depth: 0 });
    // 命名转义规则随 Claude Code 版本变化时，退回到按文件名在全部项目目录里找。
    searchDirs.push({ dir: join(home, ".claude", "projects"), needle: sessionId, depth: 1 });
  } else if (provider === "codex") {
    const created = sessionTimestamp(sessionId);
    if (created) {
      // UUIDv7 的时间戳是 UTC；按天目录命名可能与本地时区差一天，两侧都查一遍。
      for (const dayOffset of [0, -1, 1]) {
        const day = new Date(created.getTime() + dayOffset * 86_400_000);
        const dir = join(
          home,
          ".codex",
          "sessions",
          String(day.getUTCFullYear()),
          pad(day.getUTCMonth() + 1),
          pad(day.getUTCDate()),
        );
        searchDirs.push({ dir, needle: sessionId, depth: 0 });
      }
    }
    for (const root of SESSION_ROOTS.codex) searchDirs.push({ dir: join(home, root), needle: sessionId, depth: 3 });
  } else if (provider === "pi" || provider === "omp") {
    const root = provider === "pi" ? SESSION_ROOTS.pi[0] : SESSION_ROOTS.omp[0];
    searchDirs.push({ dir: join(home, root, piProjectDirName(input.cwd)), needle: sessionId, depth: 0 });
    searchDirs.push({ dir: join(home, root), needle: sessionId, depth: 1 });
  }

  const known = exactFiles.length > 0 || searchDirs.length > 0;
  return { exactFiles, searchDirs, unsupported: !known };
}
