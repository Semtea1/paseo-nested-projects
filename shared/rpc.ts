import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * 从当前 Paseo daemon 中移除指定项目及其工作区注册记录（不删除磁盘上的本地文件夹）。
 */
export const deleteProjectRpc = defineRpc({
  name: "project.delete",
  input: z.object({
    projectId: z.string().min(1).max(128),
  }),
  output: z.object({
    deleted: z.boolean(),
    removedWorkspaces: z.number().int().nonnegative().optional(),
    error: z.string().nullable(),
  }),
});

/**
 * 解析某个 agent 会话在本机的转录文件路径（例如 pi 的 `.jsonl`），
 * 方便直接复制给其他 AI 读取。路径由插件服务端在 daemon 主机上计算并校验。
 */
export const sessionPathRpc = defineRpc({
  name: "session.path",
  input: z.object({
    agentId: z.string().min(1).max(128),
  }),
  output: z.object({
    /** 可复制的会话文件（或目录）路径，未解析到时为 null。 */
    path: z.string().nullable(),
    /** 该路径在 daemon 主机上确实存在。 */
    exists: z.boolean(),
    /** 服务商（pi / claude / codex …）。 */
    provider: z.string().nullable(),
    sessionId: z.string().nullable(),
    /** codex 的历史会话是 zstd 压缩的 `.jsonl.zst`。 */
    compressed: z.boolean(),
    reason: z.enum(["ok", "invalid-agent", "no-agent", "no-session", "unsupported", "not-found", "error"]),
    error: z.string().nullable(),
  }),
});
