import type { PluginServerContext } from "@getpaseo/plugin/server";
import { deleteProject } from "./server/delete-project";
import { resolveSessionPath } from "./server/session-path";
import { deleteProjectRpc, sessionPathRpc } from "./shared/rpc";

/**
 * 服务端入口：注册项目移除与「会话文件路径」两个 RPC。
 * 后者在 daemon 主机上按服务商规则定位会话转录文件，供客户端一键复制给其他 AI 读取。
 */
export default function contribute(server: PluginServerContext) {
  server.handle(deleteProjectRpc, deleteProject);
  server.handle(sessionPathRpc, resolveSessionPath);
  return () => {};
}
