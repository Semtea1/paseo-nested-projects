/**
 * 覆盖会话路径推导的纯逻辑：各服务商的目录命名规则、UUIDv7 时间戳，
 * 以及「原生句柄是路径 / 只是会话 ID / 根本没有本地文件」三类句柄的候选规划。
 * 由 `npm test` 编译执行；不访问文件系统，因此结果与运行平台无关。
 */
import {
  claudeProjectDirName,
  handleLooksLikePath,
  piProjectDirName,
  planSessionCandidates,
  sessionTimestamp,
} from "../server/session-file";

const home = "/home/tester";
const join = (...parts: string[]): string => parts.join("/");

function check(label: string, actual: unknown, expected: unknown) {
  const left = JSON.stringify(actual);
  const right = JSON.stringify(expected);
  if (left !== right) throw new Error(`${label}: expected ${right}, got ${left}`);
  console.log(label, left);
}

// Claude Code 把工作目录里每个非字母数字字符换成一个短横线。
check("claude-dir", claudeProjectDirName("E:\\temp\\00_skills\\app"), "E--temp-00-skills-app");
check("claude-dir-posix", claudeProjectDirName("/home/tester/app"), "-home-tester-app");

// pi / omp 用首尾各两个短横线包住、分隔符逐个替换的目录名。
check("pi-dir", piProjectDirName("E:\\temp\\00_skills\\app"), "--E--temp-00_skills-app--");
check("pi-dir-posix", piProjectDirName("/home/tester/app"), "---home-tester-app--");

// 句柄只有绝对路径才当作文件位置，会话 ID 与插件私有 JSON 都不算。
check("handle-win", handleLooksLikePath("C:\\Users\\me\\.pi\\sessions\\a.jsonl"), true);
check("handle-posix", handleLooksLikePath("/home/me/.pi/sessions/a.jsonl"), true);
check("handle-id", handleLooksLikePath("01a27389-15c5-774d-97fc-73cbdb9d155f"), false);
check("handle-plugin-json", handleLooksLikePath('plugin:{"version":1}'), false);
check("handle-null", handleLooksLikePath(null), false);

const created = sessionTimestamp("019ec0ee-dbd9-7d91-a6e2-11c2d22756be");
if (!created) throw new Error("expected a timestamp from the UUIDv7 session id");
check("uuidv7-time", created.toISOString(), "2026-06-13T12:22:19.865Z");
check("uuidv4-time", sessionTimestamp("17aed0a7-7d5f-4550-98ed-7f4a2b3502e9"), null);

// pi：原生句柄直接就是会话文件，优先作为候选。
const pi = planSessionCandidates(
  {
    provider: "pi",
    cwd: "E:\\temp\\app",
    sessionId: "01a27389-15c5-774d-97fc-73cbdb9d155f",
    nativeHandle: "C:\\Users\\me\\.pi\\agent\\sessions\\--E--temp-app--\\2026-12-14T07-51-33-574Z_01a27389.jsonl",
  },
  home,
  join,
);
check("pi-exact", pi.exactFiles, [
  "C:\\Users\\me\\.pi\\agent\\sessions\\--E--temp-app--\\2026-12-14T07-51-33-574Z_01a27389.jsonl",
]);
check("pi-search-dir", pi.searchDirs[0]?.dir, "/home/tester/.pi/agent/sessions/--E--temp-app--");
check("pi-unsupported", pi.unsupported, false);

// claude：句柄只是会话 ID，路径要靠目录命名规则推导，并保留全局扫描兜底。
const claude = planSessionCandidates(
  { provider: "claude", cwd: "/home/tester/app", sessionId: "abc-123", nativeHandle: "abc-123" },
  home,
  join,
);
check("claude-exact", claude.exactFiles, ["/home/tester/.claude/projects/-home-tester-app/abc-123.jsonl"]);
check("claude-fallback-depth", claude.searchDirs[1]?.depth, 1);

// codex：按 UUIDv7 的创建日拼出岁/月/日目录，另外留一份根目录深扫。
const codex = planSessionCandidates(
  { provider: "codex", cwd: "/home/tester/app", sessionId: "019ec0ee-dbd9-7d91-a6e2-11c2d22756be", nativeHandle: null },
  home,
  join,
);
check("codex-day", codex.searchDirs[0]?.dir, "/home/tester/.codex/sessions/2026/06/13");
check("codex-day-offsets", codex.searchDirs.slice(0, 3).map((search) => search.dir), [
  "/home/tester/.codex/sessions/2026/06/13",
  "/home/tester/.codex/sessions/2026/06/12",
  "/home/tester/.codex/sessions/2026/06/14",
]);
check("codex-root", codex.searchDirs[3]?.dir, "/home/tester/.codex/sessions");

// 没有本地文件的服务商：不猜路径，交给界面提示「该服务商不落盘」。
const antigravity = planSessionCandidates(
  { provider: "antigravity", cwd: "/home/tester/app", sessionId: "plugin:{\"version\":1}", nativeHandle: null },
  home,
  join,
);
check("antigravity-unsupported", antigravity.unsupported, true);
check("antigravity-search", antigravity.searchDirs.length, 0);

// 尚未持久化的会话既没有会话 ID 也没有句柄。
const pending = planSessionCandidates(
  { provider: "pi", cwd: "/home/tester/app", sessionId: null, nativeHandle: null },
  home,
  join,
);
check("pending-unsupported", pending.unsupported, true);

console.log("session-path-check: ok");
