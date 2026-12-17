# Paseo Nested Projects

一个为 [Paseo](https://paseo.sh) 打造的侧边栏视图插件：**按文件夹包含关系自动将项目折叠成树形结构**，同时支持通过拖拽或居中弹窗自由调整分组、将子项目强制置顶到最外层，以及为每个项目自定义本地名称、线性图标与配色。

- **插件 ID**：`paseo-nested-projects`
- **当前版本**：`0.2.0`
- **运行要求**：Paseo `>= 0.19.1`（客户端侧边栏视图 + 轻量服务端项目移除 RPC）
- **语言与平台**：内置中文 / 英文双语（自动跟随 Paseo 应用语言），自适应浅色与暗色主题、桌面端与移动端紧凑布局

---

## 界面总览（浅色 / 暗色主题）

所有截图均由当前版本的 `paseo-nested-projects` 在 Paseo 实机渲染截取：

| 浅色主题（多级嵌套 + 折叠计数 + 悬停操作组） | 暗色主题（自动适配深色表面与柔和森林绿） |
| :---: | :---: |
| <img src="assets/demo-nested-tree.png" alt="浅色主题多级嵌套侧边栏" width="310" /> | <img src="assets/demo-dark-mode.png" alt="暗色主题多级嵌套侧边栏" width="310" /> |

> 上图展示了一组真实注册的本地 Git 项目：`platform` 下自动折叠出 `api`、`web` 以及更深一层的 `web/design-system`；同前缀兄弟目录 `platform-extra` 保持在顶层不被误吞；`notes` 折叠后轻显 `> 1`；鼠标悬停在 `web` 行时，行尾浮现 `···` 与圆角微立体 `+` 新建工作区按钮。

---

## 目录

- [核心功能](#核心功能)
- [实机示例](#实机示例)
  - [示例 1：行内轻量菜单（···）与快速操作](#示例-1行内轻量菜单与快速操作)
  - [示例 2：居中「编辑工作区」弹窗（名称 / 图标 / 配色）](#示例-2居中编辑工作区弹窗名称--图标--配色)
  - [示例 3：居中「移动到分组」弹窗（搜索过滤 + 防环禁用）](#示例-3居中移动到分组弹窗搜索过滤--防环禁用)
  - [示例 4：实时拖拽重嵌套与底部“移到最外层”虚线区](#示例-4实时拖拽重嵌套与底部移到最外层虚线区)
  - [示例 5：将物理嵌套的子仓库强制置顶到最外层](#示例-5将物理嵌套的子仓库强制置顶到最外层)
  - [示例 6：移除项目、归档工作区与复制会话路径](#示例-6移除项目归档工作区与复制会话路径带二次确认与残留清理)
  - [示例 7：本地持久化配置 `layout` JSON 示例](#示例-7本地持久化配置-layout-json-示例)
  - [示例 8：核心嵌套算法调用示例（开发与测试参考）](#示例-8核心嵌套算法调用示例开发与测试参考)
- [安装与启用](#安装与启用)
- [交互操作速查](#交互操作速查)
- [目录结构与本地开发](#目录结构与本地开发)
- [已知限制](#已知限制)

---

## 核心功能

- **自动按目录层级嵌套**：根据项目根目录 `rootPath` 自动计算包含关系，**最近祖先优先**；路径统一归一化（去除末尾斜杠、统一 `/`、忽略大小写，兼容 Windows 盘符），且严格按目录边界匹配，确保 `platform` 绝不会误吞兄弟目录 `platform-extra`。
- **拖拽与弹窗双路径手动编组**：
  - 桌面端按住任意项目行移动超过 `5px` 即起拖（触屏长按 `260ms`），源行淡化并出现跟随指针的自定义图标胶囊浮标，靠近顶部/底部 `30px` 自动滚屏；拖至列表底部虚线区松手即可移回最外层。
  - 点击悬停浮现的 `···` 可打开轻量上下文菜单，支持一键新建工作区、编辑外观、打开居中分组移动弹窗，或直接移到最外层。
- **树形展开 / 折叠与视觉引导**：点击含工作区或子项目的项目行即可展开 / 折叠整个子树，空项目点击直接新建工作区；嵌套层级左侧绘制细竖向引导线（前 6 层每层缩进 `16px`，超过 6 层收敛为 `8px`），折叠态轻显 `>` 与工作区数量。
- **居中外观配置弹窗**：提供实时预览卡片、自定义本地名称（1–60 字符）、11 款线性 Lucide 图标（默认柔和森林绿 `Folder`，向后兼容历史 `emoji`）与 12 色自然色板，并支持一键恢复默认。
- **移除项目与归档工作区**：`···` 菜单底部提供危险操作项 **移除项目…**，经二次确认后通过服务端 RPC 调用本机 Paseo CLI 移除项目及其工作区注册记录（**绝不删除磁盘上的本地文件夹**），并自动清理本地 `layout` 中的残留配置；悬停工作区行时行尾出现轻量归档按钮，确认后直接通过原生 SDK 归档工作区。
- **一键复制会话路径**：悬停工作区行时行尾除归档按钮外还提供复制按钮，点击即把该会话的本地转录文件路径（如 pi / omp 的 `.jsonl`、Claude Code 的 `.jsonl`、Codex 的 `.jsonl.zst`）写入剪贴板，可直接粘贴给其他 AI 读取。一个工作区存在多个会话时会弹出选择窗口；服务商不落盘（如 opencode、antigravity）或会话尚未持久化时会给出明确提示。
- **设备级非侵入存储**：布局与外观覆写仅存于本机插件配置（`layout` v1），不修改 Paseo 宿主真实项目名、工作区归属或文件系统；并发保存冲突时自动 `reload()`，防止静默丢数。

---

## 实机示例

### 示例 1：行内轻量菜单（···）与快速操作

鼠标悬停在任意项目行（移动端常驻）时，行尾会出现 `···`（更多操作）与 `+`（新建工作区）双操作组。点击 `···` 会在行右侧弹出紧凑上下文菜单：

<p align="center">
  <img src="assets/demo-row-menu.png" alt="行内轻量上下文菜单" width="310" />
</p>

- **新建工作区**：直接在该项目下创建新工作区（与点击行尾 `+` 等效）。
- **编辑工作区…**：打开居中外观编辑弹窗，自定义本地显示名、线性图标与配色。
- **移动到分组…**：打开居中移动分组弹窗，精确选择父项目或顶层。
- **移到最外层**：当项目当前处于嵌套层级中时显示，一键将其提回顶层。
- **移除项目…**：底部分割线下的红色危险操作项，弹出二次确认弹窗后从 Paseo 移除项目注册（保留磁盘本地文件）。

---

### 示例 2：居中「编辑工作区」弹窗（名称 / 图标 / 配色）

通过 `···` → **编辑工作区…** 打开原生居中 `<Modal>`，所有修改均会在顶部预览卡片中实时呈现：

<p align="center">
  <img src="assets/demo-edit-modal.png" alt="编辑工作区居中弹窗" width="760" />
</p>

- **实时预览卡片**：同步展示图标、自定义名称与项目根路径（路径过长时自动头部省略）。
- **11 款内置线性 Lucide 图标**：`Folder`（默认）、`Coffee`、`Terminal`、`Code2`、`FlaskConical`、`Bot`、`Bell`、`Cpu`、`Rocket`、`BookOpen`、`Sparkles`（历史版本保存的 `emoji` 在未切换图标前也会自动兼容渲染）。
- **12 色自然色板**：默认自适应森林绿（浅色 `#2F6B4F` / 暗色 `#76A88D`）+ `#439A58`、`#2F7CF6`、`#E5A93B`、`#E05252`、`#D9468F`、`#5B5CE6`、`#E67E33`、`#2AA889`、`#7C8594`、`#1E293B`、`#9B7BF4`，选中外环与输入框聚焦边框实时联动。
- **恢复默认**：存在任意本地覆写时显示，一键还原为目录名与默认图标配色。

---

### 示例 3：居中「移动到分组」弹窗（搜索过滤 + 防环禁用）

通过 `···` → **移动到分组…** 打开居中目标选择器。下图展示为 `web` 选择新分组时的实际效果：

<p align="center">
  <img src="assets/demo-move-modal.png" alt="移动到分组居中弹窗" width="760" />
</p>

- **自动搜索过滤**：候选项目数 **超过 4 个** 时自动出现「搜索项目…」输入框，支持按自定义名、目录名与完整路径筛选。
- **当前父级高亮**：`web` 当前所在的父项目 `platform` 自动高亮并带 `✓` 标记。
- **防循环引用保护**：`web` 的子项目 `design-system` 自动置灰禁用，防止形成“自己成为自己祖先”的非法环路。
- **视觉一致**：弹窗内同步显示每个项目的自定义图标、配色与当前树形缩进。

---

### 示例 4：实时拖拽重嵌套与底部“移到最外层”虚线区

除弹窗外，也可以直接在侧边栏中按住项目行拖拽调整层级（桌面端移动超过 `5px` 起拖；触屏长按 `260ms` 激活）：

<p align="center">
  <img src="assets/demo-drag-reparent.png" alt="拖拽项目行重嵌套" width="310" />
</p>

- 被拖动的 `Owl Agent` 原行淡化（`opacity: 0.38`），半透明胶囊浮标（带自定义图标与名称）实时跟随光标。
- 悬停的目标行 `platform` 左侧亮起强调色竖条与浅底高亮，松手即可将 `Owl Agent` 嵌套到 `platform` 下。
- 拖拽期间列表底部自动出现虚线提示区 **`松手以移到最外层`**，拖入该区域松手即可一键取消嵌套。

---

### 示例 5：将物理嵌套的子仓库强制置顶到最外层

在常见工作流中，有时会在父项目目录内孵化出独立的子仓库（例如 `incubator/owl` 物理上位于 `incubator/` 内）。默认按目录自动嵌套后，通过 **`···` → `移到最外层`** 或拖至底部虚线区，即可将其强制置顶到 0 层缩进，且刷新页面后保持置顶：

| 置顶前（按目录自动嵌套在 `incubator` 下） | 置顶后（`Owl Agent` 保持 0 层缩进，刷新不回弹） |
| :---: | :---: |
| <img src="assets/demo-nested-tree.png" alt="置顶前嵌套效果" width="310" /> | <img src="assets/demo-pinned-root.png" alt="强制置顶到最外层效果" width="310" /> |

> **背后机制**：插件仅对“磁盘上确实位于其他项目目录内”的项目写入 `roots` 例外数组，防止重启/刷新时被自动嵌套规则拉回子层；当你再次把它拖回任意父项目下时，该例外会自动清除。

---

### 示例 6：移除项目、归档工作区与复制会话路径（带二次确认与残留清理）

- **移除项目**：通过项目行 `···` → **`移除项目…`** 打开居中二次确认弹窗，明确告知将移除的项目、包含的工作区数量以及“不会删除磁盘上的本地文件夹”（若该项目下还嵌套着子项目，也会提示子项目不会被移除而是自动重新归类）：

<p align="center">
  <img src="assets/demo-remove-modal.png" alt="移除项目二次确认居中弹窗" width="760" />
</p>

  确认后，插件服务端 RPC 会先校验该项目确实属于当前 daemon，再调用本地 Paseo CLI 移除注册记录，随后客户端自动清理 `layout` 中该项目的 `parents` / `roots` / `collapsed` / `labels` 残留项。

- **归档工作区**：悬停任意工作区行（移动端常驻）时，行尾时间标签会切换为轻量归档图标按钮，点击后弹出确认弹窗，确认即调用原生 `paseo.workspaces.ref(...).archive()` 归档该工作区（保留本地文件与未提交改动）。

- **复制会话路径**：同一悬停操作组里还有一个复制按钮，点击即把该会话的本地转录文件路径写入剪贴板。插件服务端会先向 daemon 读取 agent 的持久化句柄（`provider` / `sessionId` / `nativeHandle`），再按服务商的实际落盘规则定位文件：

| 服务商 | 定位到的会话文件 | 复制结果 |
| --- | --- | --- |
| pi / omp | `~/.pi/agent/sessions/<项目目录>/<时间戳>_<sessionId>.jsonl`（`nativeHandle` 本身就是完整路径） | 可直接交给其他 AI 读取 |
| Claude Code | `~/.claude/projects/<cwd 转义目录>/<sessionId>.jsonl` | 可直接读取 |
| Codex | `~/.codex/sessions/<YYYY>/<MM>/<DD>/rollout-<时间>-<sessionId>.jsonl.zst` | zstd 压缩，需先解压 |
| opencode / antigravity 等 | 不落盘（数据库或私有格式） | 明确提示，不返回错误路径 |

  一个工作区下存在多个会话（例如先开了一个会话又新建了一个）时会先弹出居中选择弹窗；只有一个会话时直接复制，不再打扰。toast 会区分「已复制」「已复制压缩转录」「文件不存在，已复制推导出的候选路径」三种结果。

---

### 示例 7：本地持久化配置 `layout` JSON 示例

插件通过 `@getpaseo/plugin` 的 `defineSettings` 定义设备级配置文档（`id: "layout"`、`scope: "device"`、`version: 1`）。所有路径键均已归一化（统一 `/`、去尾部斜杠、全小写）：

```json
{
  "parents": {
    "/users/dev/repos/commerce-backend": "/users/dev/work/commerce-hub"
  },
  "roots": [
    "e:/demo/incubator/owl"
  ],
  "collapsed": [
    "e:/demo/notes"
  ],
  "labels": {
    "e:/demo/incubator/owl": {
      "name": "Owl Agent",
      "icon": "Bot",
      "color": "#E67E33"
    },
    "e:/demo/platform/api": {
      "icon": "Terminal",
      "color": "#2F7CF6"
    },
    "e:/demo/platform/web": {
      "icon": "Rocket",
      "color": "#E05252"
    },
    "e:/legacy/demo": {
      "name": "历史示例",
      "emoji": "🚀",
      "color": "#E05252"
    }
  }
}
```

| 字段 | 类型 | 作用说明 |
| --- | --- | --- |
| `parents` | `Record<string, string>` | 显式父子映射（子路径 → 父路径），由拖拽或「移动到分组…」写入，**优先级最高** |
| `roots` | `string[]` | 强制置顶的项目路径列表，覆盖磁盘目录包含关系，**次高优先级** |
| `collapsed` | `string[]` | 处于折叠状态的项目路径列表，同时隐藏其工作区与后代子树 |
| `labels` | `Record<string, Label>` | 本地显示名（`name`，1–60 字符）、线性图标（`icon`）、向后兼容的旧版 `emoji` 与 HEX 颜色（`color`） |

> **解析优先级**：`parents` 手动指定（目标存在且无环） > `roots` 强制置顶 > 磁盘目录最近祖先自动嵌套。

---

### 示例 8：核心嵌套算法调用示例（开发与测试参考）

嵌套解析逻辑独立封装在纯 TypeScript 模块 [`client/project-nesting.ts`](client/project-nesting.ts) 中，不依赖 React 或 Paseo 运行时，便于直接复用与单元测试：

```ts
import {
  buildProjectRows,
  planReparent,
  resolveProjectParents,
  type NestingLayout,
} from "./client/project-nesting";

const paths = [
  "/users/dev/app",
  "/users/dev/shop",
  "/users/dev/shop/owl",
  "/users/dev/app/app-extra",
];

// 1. 自动按目录层级解析父子关系
const autoParents = resolveProjectParents(paths, {}, []);
// => /users/dev/shop/owl      -> /users/dev/shop
// => /users/dev/app/app-extra -> /users/dev/app

// 2. 将位于 shop 目录下的 owl 移到最外层（自动写入 roots 置顶）
const emptyLayout: NestingLayout = { parents: {}, collapsed: [] };
const toRoot = planReparent({
  dragged: "/users/dev/shop/owl",
  target: null,
  paths,
  layout: emptyLayout,
});
// => { parents: {}, roots: ["/users/dev/shop/owl"] }

// 3. 防环拦截：试图将父项目拖入其子项目会返回 null（拒绝操作）
const cycleAttempt = planReparent({
  dragged: "/users/dev/shop",
  target: "/users/dev/shop/owl",
  paths,
  layout: emptyLayout,
});
// => null

// 4. 构建最终渲染行（折叠父节点时，子树与工作区一并隐藏）
const rows = buildProjectRows(
  [
    { key: "e:/demo/shop", refs: ["ws-1"] },
    { key: "e:/demo/shop/owl", refs: ["ws-2"] },
  ],
  { parents: {}, collapsed: ["e:/demo/shop"] },
);
// => [{ path: "e:/demo/shop", refs: ["ws-1"], depth: 0 }]
```

完整断言用例见 [`test/nesting-check.ts`](test/nesting-check.ts)。

---

## 安装与启用

### 1. 确认 Paseo 已启用插件功能

> 插件属于受信任的本地扩展代码，请确认你了解并信任所安装的源码。

首次安装插件前，请确保目标 daemon 的 `config.json` 中已设置 `"pluginsEnabled": true`（或在 Paseo 界面进入 **Settings > Plugins > Enable plugins**）：

```bash
# 查看当前 daemon 状态与配置目录
paseo daemon status --json

# 修改 <home>/config.json 开启 pluginsEnabled 后，重载配置
paseo reload --json
```

### 2. 从 GitHub 安装

```bash
paseo plugin add github:<your-account>/paseo-nested-projects
```

安装后升级：

```bash
paseo plugin update paseo-nested-projects
```

> 私有仓库：clone 由 Paseo 后台 daemon 执行，不是你的终端。daemon 必须已具备访问该仓库的凭据，否则会在安装那一刻失败。安装在 `~/.paseo/plugins/` 下的托管副本会被 `update` 覆盖、`remove` 删除，**不要在那里改代码**。

### 3. 从本地目录安装（开发用）

先把本仓库 clone 到任意位置，再使用该插件目录的**绝对路径**安装：

```powershell
# Windows (PowerShell)
git clone https://github.com/<your-account>/paseo-nested-projects.git
cd paseo-nested-projects
npm install
npm run typecheck
paseo plugin install (Get-Location).Path
```

```bash
# macOS / Linux
cd /path/to/paseo-nested-projects
npm install
npm run typecheck
paseo plugin install /path/to/paseo-nested-projects
```

检查插件运行状态：

```bash
paseo plugin ls
# 预期看到 paseo-nested-projects 状态为 running
```

### 4. 在 Paseo 中切换侧边栏视图

安装插件**不会**自动替换默认侧边栏，需在设置中手动选择一次：

1. 进入 **Settings > Sidebar > Sidebar view**（中文：**设置 > 侧边栏 > 侧边栏视图**）。
2. 选择 **Nested projects**（中文：**嵌套项目**）。

---

## 交互操作速查

| 操作目标 | 交互方式 | 效果 |
| --- | --- | --- |
| 有子项/工作区的项目行 | 单击 | 展开 / 折叠该项目的工作区与子项目树 |
| 空项目行 | 单击 | 直接打开项目（进入新建工作区界面） |
| 项目行尾 `+` 按钮 | 悬停后点击（移动端常驻） | 在该项目中快速新建工作区 |
| 项目行尾 `···` 按钮 | 悬停后点击（移动端常驻） | 打开行内菜单（新建工作区 / 编辑工作区… / 移动到分组… / 移到最外层 / 移除项目…） |
| 桌面端拖拽重嵌套 | 按住项目行拖动超过 `5px` | 拖到目标项目行松手即嵌套；拖到底部虚线区松手即移到最外层 |
| 触屏端拖拽重嵌套 | 长按项目行 `260ms` 后拖动 | 激活拖拽并按目标位置松手 |
| 工作区行 | 单击 | 打开对应工作区（当前激活工作区保持高亮） |
| 工作区行尾归档按钮 | 悬停后点击（移动端常驻） | 打开确认弹窗并归档该工作区（保留本地目录与未提交更改） |
| 工作区行尾复制按钮 | 悬停后点击（移动端常驻） | 复制该会话的本地转录文件路径（多个会话时先弹窗选择） |

---

## 目录结构与本地开发

```text
paseo-nested-projects/
├── paseo-plugin.json               # 插件清单（ID、名称、Paseo 最低版本要求）
├── package.json                    # 脚本、开发依赖与发布文件清单
├── tsconfig.json                   # TypeScript 编译配置
├── index.client.tsx                # 客户端入口：注册 addSidebarView
├── index.server.ts                 # 服务端入口：注册 project.delete 与 session.path RPC
├── OVERVIEW.md                     # Paseo 插件目录页英文简介（遵循官方发布规范）
├── README.md                       # 本说明文档与实机截图示例
├── assets/                         # README 实机截图资源
│   ├── demo-nested-tree.png
│   ├── demo-dark-mode.png
│   ├── demo-row-menu.png
│   ├── demo-edit-modal.png
│   ├── demo-move-modal.png
│   ├── demo-drag-reparent.png
│   ├── demo-pinned-root.png
│   └── demo-remove-modal.png
├── shared/
│   ├── settings.ts                 # 设备级 layout 设置的 Zod Schema 定义
│   └── rpc.ts                      # 项目移除与会话路径 RPC 的 Zod 契约定义
├── server/
│   ├── delete-project.ts           # 校验项目归属并调用本地 Paseo CLI 移除项目注册
│   ├── session-file.ts             # 各服务商会话目录命名规则与候选路径推导（纯函数）
│   └── session-path.ts             # 读取 agent 持久化句柄并在 daemon 主机上定位转录文件
├── client/
│   ├── nested-projects-view.tsx    # 侧边栏树形视图、行组件、拖拽与上下文菜单
│   ├── project-appearance.tsx      # 图标/色板定义、外观编辑、移动分组与移除/归档确认弹窗
│   ├── session-path.tsx            # 会话路径复制入口、多会话选择弹窗与剪贴板写入
│   ├── project-nesting.ts          # 路径归一化、父子解析、防环、残留清理与行构建纯逻辑
│   └── i18n.ts                     # 中 / 英双语词典
└── test/
    ├── nesting-check.ts            # 嵌套、置顶、兄弟目录、折叠与残留清理逻辑单测
    └── session-path-check.ts       # 会话目录命名、UUIDv7 时间戳与候选路径规划单测
```

### 常用开发命令

```bash
# 1. 类型检查（每次修改与重载前建议执行）
npm run typecheck

# 2. 运行纯逻辑单元测试（输出 nesting-check: ok 与 session-path-check: ok 表示全部通过）
npm test

# 3. 热重载已安装的本地插件（无需重启 daemon）
paseo plugin reload paseo-nested-projects

# 4. 查看插件状态或排障日志
paseo plugin ls
paseo plugin logs paseo-nested-projects
```

> **文档分工说明**：[`OVERVIEW.md`](OVERVIEW.md) 是面向 Paseo 插件市场（Registry）展示页的英文纯事实简介（官方校验禁止在其中包含安装命令），已同步更新至最新 UI 描述；本文件 `README.md` 面向插件使用者与开发者，包含安装步骤、实机截图示例与开发指南。

---

## 已知限制

- **工作区归属只读**：工作区属于其目录对应的宿主项目，Paseo 插件 SDK 暂未提供跨项目迁移工作区的接口，因此本视图仅支持嵌套「项目」，不提供拖拽重排「工作区」。
- **自绘侧边栏行差异**：由于 SDK 暂未导出内置侧边栏行组件，本视图自行绘制项目与工作区行；暂不包含宿主原生的项目设置面板、快捷键角标以及侧边栏列表内搜索（移除项目与归档工作区已内置支持）。
- **移除项目依赖本机 CLI**：因当前官方客户端 SDK 尚未暴露 `projects.delete` 接口，「移除项目」通过服务端 RPC 调用宿主本机的 `paseo` CLI 完成，需确保该 daemon 所在主机可执行 `paseo` 命令。
- **弹窗搜索触发阈值**：「移动到分组」居中弹窗仅在候选项目数 **大于 4 个** 时显示搜索输入框。
- **图标来源**：插件无法直接读取 Paseo 宿主私有项目图标库，因此提供 11 款精选内置 Lucide 线性图标与 12 色色板（同时向后兼容早期版本保存的 `emoji`）。
- **会话路径按服务商规则推导**：`session.path` RPC 先读取 agent 的持久化句柄，再按各服务商实际的落盘规则定位文件（pi / omp 的 `.jsonl`、Claude Code 的 `<项目目录>/<sessionId>.jsonl`、Codex 的 `rollout-*.jsonl.zst`）。opencode、antigravity 等把会话存在数据库或私有格式里的服务商会明确提示「不落盘」，而不会返回错误路径；Codex 的历史会话是 zstd 压缩包，需先解压才能直接读取。
