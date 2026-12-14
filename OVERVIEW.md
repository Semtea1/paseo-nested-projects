# Paseo Nested Projects

A sidebar view that organizes projects into a folder tree and lets you customize their hierarchy, appearance, and lifecycle.

Paseo's default sidebar keeps every registered project at the top level, so a checkout that lives inside another project's folder (`~/dev/app/web` under `~/dev/app`) appears as a sibling. This sidebar view nests it automatically while keeping full manual control.

## What it does

- **Automatic nesting**: a project whose root path sits inside another project's root is drawn underneath it. The nearest ancestor wins, and path separators and case are normalized (Windows drive letters included), so `app` never swallows sibling `app-extra`.
- **Manual nesting**: press and drag any project row onto another project row, or open its row menu (`···` -> `Move to group…`) to pick a target in a centered modal. Dropping on the dashed zone below the list, or choosing `···` -> `Move to top level`, returns the project to the top level. Explicit overrides stay active only while their target exists; stale overrides never hide a project, and moves that would make a project its own ancestor are refused (descendants are disabled in the modal).
- **Expand and collapse**: clicking a project row that has workspaces or child projects toggles its subtree; clicking an empty project opens it directly. Collapsed rows show a subtle `>` chevron and workspace count, and the collapsed state is remembered per project.
- **Edit workspace appearance**: `···` -> `Edit workspace…` opens a centered modal with a live preview card to set a custom display name, choose from 11 curated linear Lucide icons (defaulting to soft forest green `Folder`, while still rendering previously saved `emoji`), and pick from 12 icon colors. Because the host owns the real project identity, these are device-local overrides that fall back to the folder name; `Reset` clears them.
- **Remove project and archive workspace**: `···` -> `Remove project…` opens a confirmation modal and removes the project registration and its workspaces from Paseo without deleting local files on disk, while cleaning up any local layout and appearance entries for that project. Hovering a workspace row (always visible in compact layouts) reveals an `Archive` button with a confirmation modal to archive the workspace through the host API.
- **Copy session path**: hovering a workspace row also reveals a copy button that puts the session's local transcript file on the clipboard, so another AI can read it directly. The server reads the agent's persistence handle (`provider`, `sessionId`, `nativeHandle`) and resolves the file by each provider's own layout: pi and omp store the absolute `.jsonl` path in the handle, Claude Code writes `~/.claude/projects/<escaped cwd>/<sessionId>.jsonl`, and Codex writes a zstd-compressed `rollout-*.jsonl.zst` under `~/.codex/sessions/<yyyy>/<mm>/<dd>`. Providers that keep sessions in a database or private format (opencode, antigravity) are reported as unsupported instead of guessing a path. A workspace with more than one session opens a centered picker first; a single session copies immediately. The toast distinguishes a plain copy, a compressed transcript, and a derived path whose file was not found.
- **Rows and hover actions**: each project row shows its linear icon, name, a warning dot when a workspace needs attention, and vertical indent guides for nested levels (after six levels indentation tightens so deep trees remain readable). Hovering a project row (always visible on compact layouts) reveals two actions on the right: `···` for the lightweight context menu (`New workspace`, `Edit workspace…`, `Move to group…`, `Move to top level` when nested, and `Remove project…`) and a raised `+` button to create a new workspace directly.
- **Workspaces**: workspace rows appear under their owning project ordered by recent activity, showing a status dot, workspace name, branch (on non-compact layouts), and relative age (switching to `Copy path` and `Archive` actions on hover). Workspace ownership is read-only: a workspace belongs to the project of its directory on the host, so this view never re-parents workspaces.

## Dragging

- **Mouse**: press and move any project row past 5 px — the source row dims and a floating pill (with the project's icon and name) follows the pointer. The hovered drop target highlights with an accent bar and subtle fill; moving below the last row highlights the dashed "Drop here to move to top level" zone. The list auto-scrolls near its top and bottom edges.
- **Touch**: long-press a project row (260 ms) to arm dragging, then move. A normal tap keeps expanding, collapsing, or opening the project.
- Dropping a project on itself, on its current parent, or onto one of its own descendants is a no-op.

## Setup

- Requires Paseo 0.19.1 or later.
- Works on desktop, web, and mobile, adapts automatically to light and dark themes, and supports English and Chinese (following the app language).
- After enabling the plugin, select **Nested projects** under **Settings > Sidebar > Sidebar view**.

## Data and storage

The plugin reads the project and workspace lists exposed to the sidebar view and sends no data outside Paseo. Its server entry registers two local RPCs: `project.delete` verifies the project exists on the current daemon and invokes the local Paseo CLI to remove the registration without touching local files, and `session.path` resolves an agent's transcript file on the daemon host and returns its path with an existence flag.

All layout and appearance state is stored locally in one device-scope settings document, `layout` (version 1):

- `parents`: child project path -> parent project path, written by dragging or the Move to group modal.
- `roots`: projects forced to the top level. Because folder containment is the fallback parent, a project nested on disk would otherwise be re-nested when moved to the top level. Only contained projects are recorded here.
- `collapsed`: project paths whose subtree is collapsed.
- `labels`: project path -> local `name`, `icon` (or legacy `emoji`), and `color` overrides.

This document stays on the current device, survives restarts and plugin updates, and is removed with the plugin. When a save collides with a newer revision from another window, the view reloads instead of silently discarding changes.

## Known limits

- The SDK does not export built-in sidebar row components, so this view draws its own rows: it does not include host project-settings dialogs, keyboard shortcut badges, inline list search, or drag reordering of workspaces.
- Removing a project calls the local Paseo CLI on the plugin's host daemon; the CLI must be available on that host.
- Host project icons are not exposed to sidebar views, so Edit workspace provides a fixed curated set of 11 linear Lucide icons and 12 colors (with backward compatibility for previously saved `emoji`).
- The search input in the Move to group modal appears only when there are more than four candidate projects.
- Dragging begins after a 5 px move on an armed project row so regular list scrolling keeps working smoothly.
- Session paths are derived per provider: providers that keep transcripts in a database or a private format (opencode, antigravity) report “unsupported” rather than a guessed path, and Codex archives are zstd-compressed, so the copied `.jsonl.zst` needs decompressing before another AI can read it.
