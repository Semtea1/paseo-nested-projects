import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * 项目的本地外观覆写：自定义名称、线性 Lucide 图标（兼容历史保存的 emoji）与主题色。
 * 宿主持有项目的真实名称与图标，这些覆写仅与布局配置一起保存在当前设备。
 */
export const nestedProjectsLabel = z.object({
  name: z.string().min(1).max(60).optional(),
  icon: z.string().min(1).max(40).optional(),
  emoji: z.string().min(1).max(8).optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
});

/**
 * 布局配置仅保存在当前设备：项目父子覆写、强制置顶例外、折叠状态以及本地外观覆写。
 * 键采用归一化后的项目根目录路径，确保重启与插件更新后依然生效。
 *
 * `roots` 用于记录“强制置顶到最外层”的例外：由于磁盘文件夹包含关系会作为默认父级回退，
 * 物理路径位于其他项目目录内的子项目若不记录于此，会在刷新后被重新嵌套回父项目。
 *
 * 刻意不存储工作区映射：工作区归属由宿主目录决定且无跨项目迁移接口，
 * 侧边栏始终只将工作区绘制在其所属项目之下。
 */
export const nestedProjectsLayout = defineSettings({
  id: "layout",
  scope: "device",
  version: 1,
  schema: z.object({
    /** 子项目路径 → 父项目路径，通过拖拽或「移动到分组」弹窗写入。 */
    parents: z.record(z.string(), z.string()).default({}),
    /** 强制置顶到最外层的项目路径列表，用于覆盖磁盘目录包含关系。 */
    roots: z.array(z.string()).default([]),
    /** 子树处于折叠状态的项目路径列表。 */
    collapsed: z.array(z.string()).default([]),
    /** 项目路径 → 本地名称 / 图标（兼容旧版 emoji）/ 颜色覆写。 */
    labels: z.record(z.string(), nestedProjectsLabel).default({}),
  }),
});

export type NestedProjectsLayoutValues = z.infer<typeof nestedProjectsLayout.schema>;
export type NestedProjectsLabel = z.infer<typeof nestedProjectsLabel>;
