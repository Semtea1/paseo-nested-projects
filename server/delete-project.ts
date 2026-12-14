import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { execCommand, type PluginHandlerContext } from "@getpaseo/plugin/server";
import type { deleteProjectRpc } from "../shared/rpc";

const SAFE_PROJECT_ID = /^[A-Za-z0-9_-]+$/;

/**
 * 解析当前插件子进程应连接的目标 daemon 命令行参数。
 * Paseo daemon 启动插件子进程时通常会继承或注入 PASEO_HOME / PASEO_HOST 等环境变量；
 * 若显式存在，将其透传给 CLI，确保多实例（如验证沙盒）场景下精确命中当前 daemon。
 */
function buildTargetArgs(env: NodeJS.ProcessEnv): string[] {
  const args: string[] = [];
  if (env.PASEO_HOME && env.PASEO_HOME.trim().length > 0) {
    args.push("--home", env.PASEO_HOME.trim());
  } else if (env.PASEO_HOST && env.PASEO_HOST.trim().length > 0) {
    args.push("--host", env.PASEO_HOST.trim());
  }
  return args;
}

/**
 * 通过 Paseo CLI 移除当前 daemon 中的项目注册记录（保留磁盘文件夹）。
 * 调用前先通过当前 daemon 的 SDK 校验项目存在，防止误删其他实例或非法参数注入。
 */
export async function deleteProject(
  input: RpcInput<typeof deleteProjectRpc>,
  context: PluginHandlerContext,
): Promise<RpcOutput<typeof deleteProjectRpc>> {
  const projectId = input.projectId.trim();
  if (!SAFE_PROJECT_ID.test(projectId)) {
    return { deleted: false, error: `无效的项目 ID：${projectId}` };
  }

  try {
    // 先校验该项目确实存在于当前插件所属的 daemon
    const listed = await context.paseo.projects.list();
    const exists = listed.projects.some((project) => project.projectId === projectId);
    if (!exists) {
      return { deleted: false, error: "当前主机中未找到该项目，可能已被移除" };
    }
  } catch (error) {
    return {
      deleted: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  try {
    const cli = process.env.PASEO_CLI?.trim() || "paseo";
    const args = [...buildTargetArgs(process.env), "project", "delete", projectId, "--json"];
    const { stdout } = await execCommand(cli, args, {
      env: process.env,
      timeout: 15_000,
    });
    let removedWorkspaces: number | undefined;
    try {
      const parsed = JSON.parse(stdout.trim()) as { removedWorkspaces?: unknown; removedWorkspaceCount?: unknown };
      const count = parsed.removedWorkspaces ?? parsed.removedWorkspaceCount;
      if (typeof count === "number" && Number.isInteger(count) && count >= 0) {
        removedWorkspaces = count;
      }
    } catch {
      // 输出非标准 JSON 时仍视为成功，仅忽略数量解析
    }
    return { deleted: true, removedWorkspaces, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { deleted: false, error: message };
  }
}
