
const TRAILING_SEPARATORS = /[\\/]+$/;
const BACKSLASHES = /\\/g;

/**
 * Project paths come from the host, so separators differ and the host's case
 * sensitivity is unknown. Normalizing both keeps a Windows drive letter that
 * differs only in case from splitting a folder in two.
 */
export function normalizeProjectPath(path: string): string {
  return path.trim().replace(TRAILING_SEPARATORS, "").replace(BACKSLASHES, "/").toLowerCase();
}

export type ProjectParentOverrides = Readonly<Record<string, string>>;

export interface NestingLayout {
  parents: ProjectParentOverrides;
  /** Paths pinned to the top level, so folder containment does not re-parent them. */
  roots?: readonly string[];
  collapsed: readonly string[];
}

export interface ProjectGroup {
  /** The project's root path, as the host reports it. */
  key: string;
  refs: readonly unknown[];
}

export interface ProjectRow<Ref = unknown> {
  /** Normalized root path; the row's identity. */
  path: string;
  refs: readonly Ref[];
  depth: number;
}

/**
 * Resolves which project sits under which. An explicit override wins when its
 * target still exists; otherwise the nearest ancestor directory does. Overrides
 * that would close a cycle are ignored, so a stale layout can never hide a
 * project.
 */
export function resolveProjectParents(
  paths: readonly string[],
  overrides: ProjectParentOverrides,
  roots: readonly string[] = [],
): Map<string, string | null> {
  const normalized = [...new Set(paths.map(normalizeProjectPath).filter((path) => path.length > 0))];
  const known = new Set(normalized);
  const pinned = new Set(roots.map(normalizeProjectPath));
  const parentByPath = new Map<string, string | null>();

  for (const path of normalized) {
    const override = overrides[path];
    if (override) {
      const target = normalizeProjectPath(override);
      if (target !== path && known.has(target)) {
        parentByPath.set(path, target);
        continue;
      }
    }
    parentByPath.set(path, null);
  }

  for (const path of normalized) {
    const seen = new Set<string>([path]);
    let current = parentByPath.get(path) ?? null;
    while (current) {
      if (seen.has(current)) {
        parentByPath.set(path, null);
        break;
      }
      seen.add(current);
      current = parentByPath.get(current) ?? null;
    }
  }

  for (const path of normalized) {
    if (parentByPath.get(path) || !known.has(path) || pinned.has(path)) continue;
    let best: string | null = null;
    let bestLength = 0;
    for (const candidate of normalized) {
      if (candidate === path || candidate.length <= bestLength) continue;
      if (!path.startsWith(`${candidate}/`)) continue;
      best = candidate;
      bestLength = candidate.length;
    }
    parentByPath.set(path, best);
  }

  return parentByPath;
}

/** Flattens the project tree into rows, hiding the subtree of a collapsed project. */
export function buildProjectRows<Ref>(
  groups: readonly { key: string; refs: readonly Ref[] }[],
  layout: NestingLayout,
): ProjectRow<Ref>[] {
  const rows: { path: string; refs: readonly Ref[]; depth: number }[] = [];
  const byPath = new Map<string, { key: string; refs: readonly Ref[] }>();
  const paths: string[] = [];
  for (const group of groups) {
    const path = normalizeProjectPath(group.key);
    paths.push(path);
    byPath.set(path, group);
  }

  const parentByPath = resolveProjectParents(paths, layout.parents, layout.roots);
  const childrenByPath = new Map<string, string[]>();
  const roots: string[] = [];
  for (const path of byPath.keys()) {
    const parent = parentByPath.get(path) ?? null;
    if (!parent) {
      roots.push(path);
      continue;
    }
    const children = childrenByPath.get(parent);
    if (children) children.push(path);
    else childrenByPath.set(parent, [path]);
  }

  const emitted = new Set<string>();
  const append = (path: string, depth: number, hidden: boolean) => {
    if (emitted.has(path)) return;
    emitted.add(path);
    const group = byPath.get(path);
    if (!group) return;
    if (!hidden) rows.push({ path, refs: group.refs, depth });
    const childHidden = hidden || layout.collapsed.includes(path);
    for (const child of (childrenByPath.get(path) ?? []).sort((left, right) => left.localeCompare(right))) {
      append(child, depth + 1, childHidden);
    }
  };

  for (const root of roots.sort((left, right) => left.localeCompare(right))) append(root, 0, false);
  for (const path of byPath.keys()) append(path, 0, false);
  return rows;
}

/**
 * The layout patch after dropping one project onto another (or onto nothing):
 * the override table plus the pool of projects pinned to the top level.
 */
export interface ReparentPlan {
  parents: Record<string, string>;
  roots: string[];
}

export function planReparent(input: {
  dragged: string;
  target: string | null;
  paths: readonly string[];
  layout: NestingLayout;
}): ReparentPlan | null {
  const draggedPath = normalizeProjectPath(input.dragged);
  const targetPath = input.target === null ? null : normalizeProjectPath(input.target);
  if (targetPath === draggedPath) return null;

  const paths = input.paths.map(normalizeProjectPath);
  if (targetPath !== null && !paths.includes(targetPath)) return null;

  const parentByPath = resolveProjectParents(paths, input.layout.parents, input.layout.roots);
  if ((parentByPath.get(draggedPath) ?? null) === targetPath) return null;

  if (targetPath !== null) {
    let current: string | null = targetPath;
    while (current) {
      if (current === draggedPath) return null;
      current = parentByPath.get(current) ?? null;
    }
  }

  const parents: Record<string, string> = {};
  for (const [child, parent] of Object.entries(input.layout.parents)) {
    const childPath = normalizeProjectPath(child);
    if (childPath === draggedPath) continue;
    parents[childPath] = normalizeProjectPath(parent);
  }
  let roots = (input.layout.roots ?? [])
    .map(normalizeProjectPath)
    .filter((path) => path.length > 0 && path !== draggedPath);
  if (targetPath !== null) {
    parents[draggedPath] = targetPath;
  } else {
    // Pin it only when folder containment would otherwise re-parent it, so
    // roots stays a record of exceptions instead of every project ever moved.
    const contained = paths.some(
      (candidate) => candidate !== draggedPath && draggedPath.startsWith(`${candidate}/`),
    );
    if (contained && !roots.includes(draggedPath)) roots = [...roots, draggedPath];
  }
  return { parents, roots };
}

/**
 * 项目从 Paseo 移除后，清理本地布局配置中与该项目路径关联的所有残留项
 * （含 parents 的子/父引用、roots、collapsed 以及 labels）。
 */
export function pruneProjectFromLayout<Label>(
  layout: {
    parents: Readonly<Record<string, string>>;
    roots?: readonly string[];
    collapsed: readonly string[];
    labels?: Readonly<Record<string, Label>>;
  },
  removedPath: string,
): {
  parents: Record<string, string>;
  roots: string[];
  collapsed: string[];
  labels: Record<string, Label>;
} {
  const target = normalizeProjectPath(removedPath);
  const parents: Record<string, string> = {};
  for (const [child, parent] of Object.entries(layout.parents)) {
    const childPath = normalizeProjectPath(child);
    const parentPath = normalizeProjectPath(parent);
    if (childPath === target || parentPath === target) continue;
    parents[childPath] = parentPath;
  }
  const roots = (layout.roots ?? [])
    .map(normalizeProjectPath)
    .filter((entry) => entry.length > 0 && entry !== target);
  const collapsed = layout.collapsed
    .map(normalizeProjectPath)
    .filter((entry) => entry.length > 0 && entry !== target);
  const labels: Record<string, Label> = {};
  for (const [key, value] of Object.entries(layout.labels ?? {})) {
    const normalized = normalizeProjectPath(key);
    if (normalized === target) continue;
    labels[normalized] = value;
  }
  return { parents, roots, collapsed, labels };
}
