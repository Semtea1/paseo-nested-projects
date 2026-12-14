import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  Pressable,
  ScrollView,
  Text,
  View,
  type GestureResponderEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type TextStyle,
} from "react-native";
import type { AgentRef, PluginSidebarViewProps, ProjectRef, WorkspaceRef } from "@getpaseo/plugin/client";
import {
  usePaseo,
  useProject,
  useProjects,
  useRpc,
  useSettings,
  useTranslation,
  useWorkspace,
  useWorkspaces,
} from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { nestedProjectsMessages } from "./i18n";
import { deleteProjectRpc } from "../shared/rpc";
import { nestedProjectsLayout, type NestedProjectsLabel, type NestedProjectsLayoutValues } from "../shared/settings";
import {
  ArchiveWorkspaceModal,
  DeleteProjectModal,
  EditProjectModal,
  MoveProjectModal,
  ProjectGlyph,
  isDarkTheme,
  lastSegment,
  overlayFill,
  withAlpha,
  type SidebarTheme,
} from "./project-appearance";
import {
  buildProjectRows,
  planReparent,
  pruneProjectFromLayout,
  resolveProjectParents,
  type ProjectRow,
} from "./project-nesting";
import { SessionPickerModal, useCopySessionPath, useSessionsByWorkspace } from "./session-path";

type Layout = PluginSidebarViewProps["layout"];
type WorkspaceIndicator = "needs_input" | "failed" | "running" | "attention" | "done";
type AgeUnit = "now" | "minutes" | "hours" | "days" | "weeks";

const EMPTY_LAYOUT: NestedProjectsLayoutValues = { parents: {}, roots: [], collapsed: [], labels: {} };
const EMPTY_SESSIONS: readonly AgentRef[] = [];

const ROW_INSET = 8;
const INDENT = 16;
const MAX_INDENT_DEPTH = 6;
const DEEP_INDENT = 8;
const PROJECT_ROW_HEIGHT = 36;
const WORKSPACE_ROW_HEIGHT = 30;
const ROOT_ZONE_HEIGHT = 36;
const DRAG_SLOP = 5;

/** Keeps deep trees readable: indentation grows linearly, then slows down. */
function indentFor(depth: number): number {
  if (depth <= MAX_INDENT_DEPTH) return depth * INDENT;
  return MAX_INDENT_DEPTH * INDENT + (depth - MAX_INDENT_DEPTH) * DEEP_INDENT;
}

/** Subtle vertical hairlines connecting nested items under their ancestor icons. */
function IndentGuides({ depth, color }: { depth: number; color: string }) {
  if (depth <= 0) return null;
  const lines = [];
  for (let level = 0; level < depth; level += 1) {
    lines.push(
        <View
        key={level}
        style={{
          position: "absolute",
          left: indentFor(level) + 16,
          top: 0,
          bottom: 0,
          width: 1,
          backgroundColor: color,
        }}
      />,
    );
  }
  return <>{lines}</>;
}

/** Web press events carry the pointer that started the press; native ones do not. */
function pointerTypeOf(event: GestureResponderEvent): string | null {
  const native: unknown = event.nativeEvent;
  if (native && typeof native === "object" && "pointerType" in native) {
    return typeof native.pointerType === "string" ? native.pointerType : null;
  }
  return null;
}

function indicatorColor(indicator: WorkspaceIndicator, theme: SidebarTheme): string {
  if (indicator === "running") return theme.colors.accent;
  if (indicator === "needs_input" || indicator === "attention") return theme.colors.statusWarning;
  if (indicator === "failed") return theme.colors.statusDanger;
  return theme.colors.foregroundMuted;
}

function ageOf(iso: string | null): { unit: AgeUnit; count: number } | null {
  if (!iso) return null;
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return null;
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60_000));
  if (minutes < 1) return { unit: "now", count: 0 };
  if (minutes < 60) return { unit: "minutes", count: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { unit: "hours", count: hours };
  const days = Math.floor(hours / 24);
  if (days < 7) return { unit: "days", count: days };
  return { unit: "weeks", count: Math.floor(days / 7) };
}

function AgeText({ iso, color, style }: { iso: string | null; color: string; style?: StyleProp<TextStyle> }) {
  const { t } = useTranslation(nestedProjectsMessages);
  const age = ageOf(iso);
  if (!age) return null;
  const label =
    age.unit === "now"
      ? t("time.now")
      : age.unit === "minutes"
        ? t("time.minutes", { count: age.count })
        : age.unit === "hours"
          ? t("time.hours", { count: age.count })
          : age.unit === "days"
            ? t("time.days", { count: age.count })
            : t("time.weeks", { count: age.count });
  return (
    <Text numberOfLines={1} style={[{ fontSize: 11, color, opacity: 0.72, fontVariant: ["tabular-nums"] }, style]}>
      {label}
    </Text>
  );
}

function WorkspaceRow({
  workspaceRef,
  depth,
  theme,
  dark,
  compact,
  selected,
  sessionsFor,
  onOpen,
  onArchive,
  onCopySession,
}: {
  workspaceRef: WorkspaceRef;
  depth: number;
  theme: SidebarTheme;
  dark: boolean;
  compact: boolean;
  selected: boolean;
  sessionsFor: (workspaceKey: string) => readonly AgentRef[];
  onOpen: (ref: WorkspaceRef) => void;
  onArchive: (ref: WorkspaceRef, name: string, branch: string | null) => void;
  onCopySession: (ref: WorkspaceRef, name: string, sessions: readonly AgentRef[]) => void;
}) {
  const { t } = useTranslation(nestedProjectsMessages);
  const workspace = useWorkspace(workspaceRef);
  const sessions = sessionsFor(workspaceRef.key);
  const [hover, setHover] = useState(false);
  const [archiveHover, setArchiveHover] = useState(false);
  const [copyHover, setCopyHover] = useState(false);
  if (!workspace) return null;
  const background = selected ? overlayFill(dark, "selected") : hover ? overlayFill(dark, "hover") : "transparent";
  const ageIso = workspace.lastPromptAt ?? workspace.statusEnteredAt ?? workspace.createdAt;
  const activeText = selected || hover || workspace.indicator !== "done";
  const showActions = compact || hover || archiveHover || copyHover;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("row.openWorkspace", { name: workspace.name })}
      accessibilityHint={workspace.indicatorLabel ?? undefined}
      onPress={() => onOpen(workspaceRef)}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        height: WORKSPACE_ROW_HEIGHT,
        marginHorizontal: ROW_INSET,
        borderRadius: 7,
        paddingLeft: indentFor(depth) + 14,
        paddingRight: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 7,
        backgroundColor: pressed ? overlayFill(dark, "selected") : background,
      })}
    >
      <IndentGuides depth={depth} color={withAlpha(theme.colors.border, dark ? 0.55 : 0.85)} />
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: indicatorColor(workspace.indicator, theme),
          opacity: workspace.indicator === "done" ? 0.35 : 1,
        }}
      />
      <Text
        numberOfLines={1}
        style={{
          flexShrink: 1,
          fontSize: 13,
          color: activeText ? theme.colors.foreground : theme.colors.foregroundMuted,
          fontWeight: selected ? "500" : "400",
        }}
      >
        {workspace.name}
      </Text>
      {!compact && workspace.branch ? (
        <Text
          numberOfLines={1}
          style={{
            flexShrink: 1,
            fontSize: 11,
            color: theme.colors.foregroundMuted,
            opacity: 0.6,
          }}
        >
          {workspace.branch}
        </Text>
      ) : null}
      <View style={{ flex: 1 }} />
      {showActions ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("row.copySession", { name: workspace.name })}
            hitSlop={4}
            onPress={(event) => {
              event.stopPropagation();
              onCopySession(workspaceRef, workspace.name, sessions);
            }}
            onPressIn={(event) => event.stopPropagation()}
            onHoverIn={() => setCopyHover(true)}
            onHoverOut={() => setCopyHover(false)}
            style={{
              width: 22,
              height: 22,
              borderRadius: 5,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: copyHover ? overlayFill(dark, "selected") : "transparent",
            }}
          >
            <Icon
              name="Copy"
              size={13}
              color={copyHover ? theme.colors.foreground : theme.colors.foregroundMuted}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("row.archiveWorkspace", { name: workspace.name })}
            hitSlop={4}
            onPress={(event) => {
              event.stopPropagation();
              onArchive(workspaceRef, workspace.name, workspace.branch ?? null);
            }}
            onPressIn={(event) => event.stopPropagation()}
            onHoverIn={() => setArchiveHover(true)}
            onHoverOut={() => setArchiveHover(false)}
            style={{
              width: 22,
              height: 22,
              borderRadius: 5,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: archiveHover ? overlayFill(dark, "selected") : "transparent",
            }}
          >
            <Icon
              name="Archive"
              size={13}
              color={archiveHover ? theme.colors.foreground : theme.colors.foregroundMuted}
            />
          </Pressable>
        </View>
      ) : (
        <AgeText iso={ageIso} color={theme.colors.foregroundMuted} />
      )}
    </Pressable>
  );
}

function ProjectSection({
  row,
  label,
  collapsed,
  hasChildren,
  first,
  menuActive,
  theme,
  dark,
  layout,
  selectedWorkspaceKey,
  sessionsFor,
  isDragging,
  isDropTarget,
  onToggle,
  onOpenProject,
  onOpenWorkspace,
  onArchiveWorkspace,
  onCopySessionPath,
  onMenu,
  onRowRef,
  onDragStart,
  onDragMove,
  onDragEnd,
}: {
  row: ProjectRow<ProjectRef>;
  label?: NestedProjectsLabel;
  collapsed: boolean;
  hasChildren: boolean;
  first: boolean;
  menuActive: boolean;
  theme: SidebarTheme;
  dark: boolean;
  layout: Layout;
  selectedWorkspaceKey: string | null;
  sessionsFor: (workspaceKey: string) => readonly AgentRef[];
  isDragging: boolean;
  isDropTarget: boolean;
  onToggle: (path: string) => void;
  onOpenProject: (ref: ProjectRef) => void;
  onOpenWorkspace: (ref: WorkspaceRef) => void;
  onArchiveWorkspace: (ref: WorkspaceRef, name: string, branch: string | null) => void;
  onCopySessionPath: (ref: WorkspaceRef, name: string, sessions: readonly AgentRef[]) => void;
  onMenu: (path: string, name: string, ref: ProjectRef, workspaceCount: number) => void;
  onRowRef: (path: string, node: View | null) => void;
  onDragStart: (path: string, name: string) => void;
  onDragMove: (pageY: number) => void;
  onDragEnd: (pageY: number | null) => void;
}) {
  const { t } = useTranslation(nestedProjectsMessages);
  const projectRef = row.refs[0];
  const project = useProject(projectRef);
  const fallbackName = project?.displayName ?? lastSegment(row.path);
  const name = label?.name ?? fallbackName;

  const workspaces = useWorkspaces({
    where: (workspace) => workspace.project.key === projectRef.key,
    orderBy: (left, right) =>
      (right.lastPromptAt ?? right.createdAt ?? "").localeCompare(left.lastPromptAt ?? left.createdAt ?? ""),
  });
  const attention = useWorkspaces({
    where: (workspace) =>
      workspace.project.key === projectRef.key &&
      workspace.indicator !== "done" &&
      workspace.indicator !== "running",
  });

  const [hover, setHover] = useState(false);
  const [moreHover, setMoreHover] = useState(false);
  const [plusHover, setPlusHover] = useState(false);
  const armedRef = useRef(false);
  const compact = layout.compact;
  const expandable = hasChildren || workspaces.length > 0;
  const hasSelectedWorkspace =
    selectedWorkspaceKey !== null && workspaces.some((workspace) => workspace.key === selectedWorkspaceKey);

  const handleDragStart = useCallback(() => onDragStart(row.path, name), [onDragStart, row.path, name]);
  const panHandlers = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          armedRef.current && Math.abs(gesture.dx) + Math.abs(gesture.dy) > DRAG_SLOP,
        onPanResponderGrant: () => {
          armedRef.current = false;
          handleDragStart();
        },
        onPanResponderMove: (_event, gesture) => onDragMove(gesture.moveY || gesture.y0 + gesture.dy),
        onPanResponderRelease: (_event, gesture) => onDragEnd(gesture.moveY || gesture.y0 + gesture.dy),
        onPanResponderTerminate: () => onDragEnd(null),
        onPanResponderTerminationRequest: () => false,
      }).panHandlers,
    [handleDragStart, onDragMove, onDragEnd],
  );

  const actionsVisible = compact || hover || menuActive || moreHover || plusHover;
  const highlighted = hover || menuActive;
  const rowFill = isDropTarget
    ? withAlpha(theme.colors.accent, dark ? 0.18 : 0.11)
    : highlighted
      ? overlayFill(dark, "hover")
      : "transparent";

  return (
    <View
      ref={(node) => onRowRef(row.path, node)}
      {...panHandlers}
      style={{ marginTop: row.depth === 0 && !first ? 3 : 0 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          expandable
            ? collapsed
              ? t("row.expand", { name })
              : t("row.collapse", { name })
            : t("row.openProject", { name })
        }
        onPress={() => {
          if (expandable) onToggle(row.path);
          else onOpenProject(projectRef);
        }}
        onLongPress={() => {
          armedRef.current = true;
        }}
        delayLongPress={260}
        onPressIn={(event: GestureResponderEvent) => {
          armedRef.current = layout.platform === "web" && pointerTypeOf(event) !== "touch";
        }}
        onPressOut={() => {
          armedRef.current = false;
        }}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        style={({ pressed }) => ({
          height: PROJECT_ROW_HEIGHT,
          marginHorizontal: ROW_INSET,
          borderRadius: 8,
          paddingLeft: indentFor(row.depth) + 8,
          paddingRight: 6,
          flexDirection: "row",
          alignItems: "center",
          gap: 9,
          backgroundColor: isDropTarget ? rowFill : pressed ? overlayFill(dark, "selected") : rowFill,
          opacity: isDragging ? 0.38 : 1,
        })}
      >
        <IndentGuides depth={row.depth} color={withAlpha(theme.colors.border, dark ? 0.55 : 0.85)} />
        {isDropTarget ? (
          <View
            style={{
              position: "absolute",
              left: 0,
              top: 6,
              bottom: 6,
              width: 2.5,
              borderRadius: 2,
              backgroundColor: theme.colors.accent,
            }}
          />
        ) : null}

        <ProjectGlyph label={label} dark={dark} size={16} />

        <Text
          numberOfLines={1}
          style={{
            flexShrink: 1,
            fontSize: 13.5,
            fontWeight: highlighted || hasSelectedWorkspace ? "500" : "400",
            color: highlighted || hasSelectedWorkspace ? theme.colors.foreground : withAlpha(theme.colors.foreground, dark ? 0.86 : 0.78),
          }}
        >
          {name}
        </Text>

        {attention.length > 0 ? (
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.statusWarning }} />
        ) : null}

        {expandable && collapsed && !actionsVisible ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2, opacity: 0.55 }}>
            <Icon name="ChevronRight" size={12} color={theme.colors.foregroundMuted} />
            {workspaces.length > 0 ? (
              <Text
                accessibilityLabel={t("row.count", { count: workspaces.length })}
                style={{ fontSize: 11, color: theme.colors.foregroundMuted, fontVariant: ["tabular-nums"] }}
              >
                {workspaces.length}
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={{ flex: 1 }} />

        {/* Qoder-inspired hover actions: subtle "..." menu + elevated rounded "+" button */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            opacity: actionsVisible ? 1 : 0,
            pointerEvents: actionsVisible ? "auto" : "none",
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("row.actions", { name })}
            hitSlop={4}
            onPress={(event) => {
              event.stopPropagation();
              onMenu(row.path, fallbackName, projectRef, workspaces.length);
            }}
            onPressIn={(event) => event.stopPropagation()}
            onHoverIn={() => setMoreHover(true)}
            onHoverOut={() => setMoreHover(false)}
            style={{
              width: 24,
              height: 24,
              borderRadius: 6,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: moreHover || menuActive ? overlayFill(dark, "selected") : "transparent",
            }}
          >
            <Icon name="Ellipsis" size={15} color={theme.colors.foregroundMuted} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("row.newWorkspace", { name })}
            hitSlop={4}
            onPress={(event) => {
              event.stopPropagation();
              onOpenProject(projectRef);
            }}
            onPressIn={(event) => event.stopPropagation()}
            onHoverIn={() => setPlusHover(true)}
            onHoverOut={() => setPlusHover(false)}
            style={{
              width: 24,
              height: 24,
              borderRadius: 6,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: plusHover
                ? dark
                  ? theme.colors.surface2
                  : theme.colors.surface0
                : dark
                  ? theme.colors.surface1
                  : theme.colors.surface0,
              borderWidth: 1,
              borderColor: plusHover ? theme.colors.border : withAlpha(theme.colors.border, dark ? 0.9 : 0.75),
              shadowColor: "#000000",
              shadowOpacity: dark ? 0.25 : 0.06,
              shadowRadius: 2,
              shadowOffset: { width: 0, height: 1 },
              elevation: 1,
            }}
          >
            <Icon name="Plus" size={14} color={theme.colors.foreground} />
          </Pressable>
        </View>
      </Pressable>

      {!collapsed
        ? workspaces.map((workspaceRef) => (
            <WorkspaceRow
              key={workspaceRef.key}
              workspaceRef={workspaceRef}
              depth={row.depth + 1}
              theme={theme}
              dark={dark}
              compact={compact}
              selected={selectedWorkspaceKey === workspaceRef.key}
              sessionsFor={sessionsFor}
              onOpen={onOpenWorkspace}
              onArchive={onArchiveWorkspace}
              onCopySession={onCopySessionPath}
            />
          ))
        : null}
    </View>
  );
}

function MenuActionItem({
  icon,
  label,
  theme,
  dark,
  danger = false,
  onPress,
}: {
  icon: string;
  label: string;
  theme: SidebarTheme;
  dark: boolean;
  danger?: boolean;
  onPress: () => void;
}) {
  const [hover, setHover] = useState(false);
  const iconColor = danger ? theme.colors.statusDanger : theme.colors.foregroundMuted;
  const textColor = danger ? theme.colors.statusDanger : theme.colors.foreground;
  const hoverFill = danger
    ? withAlpha(theme.colors.statusDanger, dark ? 0.16 : 0.08)
    : overlayFill(dark, "hover");
  const pressedFill = danger
    ? withAlpha(theme.colors.statusDanger, dark ? 0.24 : 0.14)
    : overlayFill(dark, "selected");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        height: 32,
        borderRadius: 6,
        paddingHorizontal: 9,
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        backgroundColor: pressed ? pressedFill : hover ? hoverFill : "transparent",
      })}
    >
      <Icon name={icon} size={14} color={iconColor} />
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, color: textColor }}>
        {label}
      </Text>
    </Pressable>
  );
}

function RowActionMenu({
  theme,
  dark,
  top,
  isNested,
  onNewWorkspace,
  onEdit,
  onMove,
  onMoveToRoot,
  onRemove,
  onClose,
}: {
  theme: SidebarTheme;
  dark: boolean;
  top: number;
  isNested: boolean;
  onNewWorkspace: () => void;
  onEdit: () => void;
  onMove: () => void;
  onMoveToRoot: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation(nestedProjectsMessages);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("menu.close")}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        onPress={onClose}
      />
      <View
        style={{
          position: "absolute",
          right: ROW_INSET + 2,
          top,
          width: 176,
          padding: 4,
          backgroundColor: theme.colors.surface0,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: theme.colors.border,
          shadowColor: "#000000",
          shadowOpacity: dark ? 0.5 : 0.12,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 6 },
          elevation: 12,
        }}
      >
        <MenuActionItem icon="Plus" label={t("menu.newWorkspace")} theme={theme} dark={dark} onPress={onNewWorkspace} />
        <MenuActionItem icon="Pencil" label={t("menu.edit")} theme={theme} dark={dark} onPress={onEdit} />
        <MenuActionItem icon="FolderInput" label={t("menu.move")} theme={theme} dark={dark} onPress={onMove} />
        {isNested ? (
          <MenuActionItem icon="CornerLeftUp" label={t("menu.root")} theme={theme} dark={dark} onPress={onMoveToRoot} />
        ) : null}
        <View style={{ height: 1, backgroundColor: withAlpha(theme.colors.border, 0.7), marginVertical: 4, marginHorizontal: 6 }} />
        <MenuActionItem icon="Trash2" label={t("menu.remove")} theme={theme} dark={dark} danger onPress={onRemove} />
      </View>
    </>
  );
}

export function NestedProjectsView({ theme, layout, navigation, active }: PluginSidebarViewProps) {
  const { t } = useTranslation(nestedProjectsMessages);
  const paseo = usePaseo();
  const deleteProject = useRpc(deleteProjectRpc);
  const copySessionPath = useCopySessionPath();
  const settings = useSettings(nestedProjectsLayout);
  const groups = useProjects({ groupBy: (project) => project.rootPath });
  const values = settings.status === "ready" ? settings.values : EMPTY_LAYOUT;

  const sections = useMemo(() => groups.map((group) => ({ key: group.key, refs: group.items })), [groups]);
  const rows = useMemo(() => buildProjectRows(sections, values), [sections, values]);
  const fullRows = useMemo(
    () => buildProjectRows(sections, { parents: values.parents, roots: values.roots, collapsed: [] }),
    [sections, values.parents, values.roots],
  );
  const allPaths = useMemo(() => fullRows.map((row) => row.path), [fullRows]);
  const parentByPath = useMemo(
    () => resolveProjectParents(allPaths, values.parents, values.roots),
    [allPaths, values.parents, values.roots],
  );
  const hasChildren = useMemo(() => {
    const parents = new Set<string>();
    for (const parent of parentByPath.values()) if (parent) parents.add(parent);
    return parents;
  }, [parentByPath]);

  const dark = isDarkTheme(theme);

  const sessionsByWorkspace = useSessionsByWorkspace();
  const sessionsFor = useCallback(
    (workspaceKey: string): readonly AgentRef[] => sessionsByWorkspace.get(workspaceKey) ?? EMPTY_SESSIONS,
    [sessionsByWorkspace],
  );

  const valuesRef = useRef(values);
  const allPathsRef = useRef<readonly string[]>(allPaths);
  const settingsRef = useRef(settings);
  useEffect(() => {
    valuesRef.current = values;
  }, [values]);
  useEffect(() => {
    allPathsRef.current = allPaths;
  }, [allPaths]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const saveLayout = useCallback(
    async (patch: Partial<NestedProjectsLayoutValues>): Promise<boolean> => {
      const current = settingsRef.current;
      if (current.status !== "ready") return false;
      const ok = await current.save({ ...current.values, ...patch }, current.revision);
      if (!ok) await current.reload();
      return ok;
    },
    [],
  );

  const saveLabel = useCallback(
    (path: string, next: NestedProjectsLabel | null) => {
      if (settings.status !== "ready") return;
      const labels = { ...settings.values.labels };
      if (next) labels[path] = next;
      else delete labels[path];
      saveLayout({ labels });
    },
    [saveLayout, settings],
  );

  const toggleCollapsed = useCallback(
    (path: string) => {
      if (settings.status !== "ready") return;
      const collapsed = settings.values.collapsed.includes(path)
        ? settings.values.collapsed.filter((entry) => entry !== path)
        : [...settings.values.collapsed, path];
      saveLayout({ collapsed });
    },
    [saveLayout, settings],
  );

  const viewportRef = useRef<View | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);
  const scrollYRef = useRef(0);
  const viewportTopRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const rowNodesRef = useRef(new Map<string, View>());
  const rowYRef = useRef(new Map<string, { top: number; height: number }>());
  const scrollAtMeasureRef = useRef(0);
  const pointerYRef = useRef(0);
  const dragPathRef = useRef<string | null>(null);
  const hoverPathRef = useRef<string | null>(null);
  const overRootRef = useRef(false);
  const ghostY = useRef(new Animated.Value(0)).current;
  const ghostOpacity = useRef(new Animated.Value(0)).current;

  const [drag, setDrag] = useState<{ path: string; name: string } | null>(null);
  const [hoverPath, setHoverPath] = useState<string | null>(null);
  const [overRoot, setOverRoot] = useState(false);
  const [menu, setMenu] = useState<{
    path: string;
    fallbackName: string;
    ref: ProjectRef;
    workspaceCount: number;
    top: number;
  } | null>(null);
  const [editing, setEditing] = useState<{ path: string; fallbackName: string } | null>(null);
  const [moving, setMoving] = useState<{ path: string; name: string } | null>(null);
  const [removing, setRemoving] = useState<{
    path: string;
    name: string;
    ref: ProjectRef;
    workspaceCount: number;
    hasChildren: boolean;
  } | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<{
    ref: WorkspaceRef;
    name: string;
    branch: string | null;
  } | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [sessionPicker, setSessionPicker] = useState<{
    name: string;
    sessions: readonly AgentRef[];
  } | null>(null);

  const handleCopySession = useCallback(
    (ref: WorkspaceRef, name: string, sessions: readonly AgentRef[]) => {
      setMenu(null);
      if (sessions.length === 0) {
        void copySessionPath(null);
        return;
      }
      if (sessions.length === 1) {
        void copySessionPath(sessions[0].id);
        return;
      }
      setSessionPicker({ name, sessions });
    },
    [copySessionPath],
  );

  const menuRef = useRef(menu);
  useEffect(() => {
    menuRef.current = menu;
  }, [menu]);

  const measureViewport = useCallback(() => {
    viewportRef.current?.measureInWindow((_x: number, y: number, _width: number, height: number) => {
      viewportTopRef.current = y;
      viewportHeightRef.current = height;
    });
  }, []);

  const handleRowRef = useCallback((path: string, node: View | null) => {
    if (node) rowNodesRef.current.set(path, node);
    else rowNodesRef.current.delete(path);
  }, []);

  const measureRows = useCallback(() => {
    scrollAtMeasureRef.current = scrollYRef.current;
    for (const [path, node] of rowNodesRef.current) {
      node.measureInWindow((_x: number, y: number, _width: number, height: number) => {
        rowYRef.current.set(path, { top: y, height });
      });
    }
  }, []);

  const hitTest = useCallback((pageY: number): { path: string | null; root: boolean } => {
    let lastBottom = viewportTopRef.current;
    const delta = scrollYRef.current - scrollAtMeasureRef.current;
    for (const [path, box] of rowYRef.current) {
      const rowTop = box.top - delta;
      const rowBottom = rowTop + box.height;
      if (rowBottom > lastBottom) lastBottom = rowBottom;
      if (path !== dragPathRef.current && pageY >= rowTop && pageY < rowBottom) {
        return { path, root: false };
      }
    }
    return { path: null, root: pageY >= lastBottom - 2 };
  }, []);

  const beginDrag = useCallback(
    (path: string, name: string) => {
      setMenu(null);
      measureViewport();
      measureRows();
      dragPathRef.current = path;
      pointerYRef.current = 0;
      ghostY.setValue(-40);
      ghostOpacity.setValue(0);
      setDrag({ path, name });
    },
    [ghostOpacity, ghostY, measureRows, measureViewport],
  );

  const moveDrag = useCallback(
    (pageY: number) => {
      if (!dragPathRef.current) return;
      pointerYRef.current = pageY;
      ghostOpacity.setValue(1);
      ghostY.setValue(Math.min(Math.max(-8, pageY - viewportTopRef.current - 18), Math.max(0, viewportHeightRef.current - 26)));
      const hit = hitTest(pageY);
      if (hit.path !== hoverPathRef.current) {
        hoverPathRef.current = hit.path;
        setHoverPath(hit.path);
      }
      const root = hit.root && !hit.path;
      if (root !== overRootRef.current) {
        overRootRef.current = root;
        setOverRoot(root);
      }
    },
    [ghostOpacity, ghostY, hitTest],
  );

  const applyReparent = useCallback(
    (dragged: string, target: string | null) => {
      const next = planReparent({ dragged, target, paths: allPathsRef.current, layout: valuesRef.current });
      if (next) saveLayout({ parents: next.parents, roots: next.roots });
    },
    [saveLayout],
  );

  const endDrag = useCallback(
    (pageY: number | null) => {
      const path = dragPathRef.current;
      dragPathRef.current = null;
      ghostOpacity.setValue(0);
      setDrag(null);
      hoverPathRef.current = null;
      setHoverPath(null);
      overRootRef.current = false;
      setOverRoot(false);
      if (!path || pageY === null) return;
      const own = rowYRef.current.get(path);
      const ownTop = own ? own.top - (scrollYRef.current - scrollAtMeasureRef.current) : 0;
      if (own && pageY >= ownTop && pageY < ownTop + own.height) return;
      const hit = hitTest(pageY);
      if (!hit.path && !hit.root) return;
      applyReparent(path, hit.path);
    },
    [applyReparent, ghostOpacity, hitTest],
  );

  useEffect(() => {
    const visible = new Set(rows.map((row) => row.path));
    for (const path of [...rowYRef.current.keys()]) {
      if (!visible.has(path)) rowYRef.current.delete(path);
    }
  }, [rows]);

  useEffect(() => {
    if (!drag) return undefined;
    const timer = setInterval(() => {
      const pointerY = pointerYRef.current;
      if (pointerY <= 0) return;
      const top = viewportTopRef.current;
      const height = viewportHeightRef.current;
      const margin = 30;
      let delta = 0;
      if (pointerY < top + margin) delta = -Math.min(16, Math.ceil((top + margin - pointerY) / 2));
      else if (pointerY > top + height - margin) delta = Math.min(16, Math.ceil((pointerY - (top + height - margin)) / 2));
      if (delta !== 0) {
        const next = Math.max(0, scrollYRef.current + delta);
        scrollRef.current?.scrollTo({ y: next, animated: false });
      }
    }, 32);
    return () => clearInterval(timer);
  }, [drag]);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollYRef.current = event.nativeEvent.contentOffset.y;
    if (menuRef.current) setMenu(null);
  }, []);

  const openMenu = useCallback((path: string, fallbackName: string, ref: ProjectRef, workspaceCount: number) => {
    const node = rowNodesRef.current.get(path);
    const viewportTop = viewportTopRef.current;
    const height = viewportHeightRef.current || 320;
    const place = (boxTop: number) =>
      Math.max(8, Math.min(boxTop - viewportTop + PROJECT_ROW_HEIGHT + 4, height - 208));
    if (!node) {
      setMenu({ path, fallbackName, ref, workspaceCount, top: 48 });
      return;
    }
    node.measureInWindow((_x: number, y: number) => {
      setMenu({ path, fallbackName, ref, workspaceCount, top: place(y) });
    });
  }, []);

  const confirmRemoveProject = useCallback(async () => {
    if (!removing || removeBusy) return;
    setRemoveBusy(true);
    setRemoveError(null);
    try {
      const result = await deleteProject({ projectId: removing.ref.id });
      if (!result.deleted) {
        setRemoveError(result.error ?? t("remove.failed"));
        return;
      }
      // 移除成功后同步清理本地布局与外观残留记录（等待保存完成再关闭弹窗）
      const currentSettings = settingsRef.current;
      if (currentSettings.status === "ready") {
        const cleaned = pruneProjectFromLayout(currentSettings.values, removing.path);
        await saveLayout(cleaned);
      }
      setRemoving(null);
    } catch (error) {
      setRemoveError(error instanceof Error ? error.message : t("remove.failed"));
    } finally {
      setRemoveBusy(false);
    }
  }, [deleteProject, removeBusy, removing, saveLayout, t]);

  const confirmArchiveWorkspace = useCallback(async () => {
    if (!archiving || archiveBusy) return;
    setArchiveBusy(true);
    setArchiveError(null);
    try {
      const result = await paseo.workspaces.ref(archiving.ref).archive();
      if (result.error) {
        setArchiveError(result.error);
        return;
      }
      setArchiving(null);
    } catch (error) {
      setArchiveError(error instanceof Error ? error.message : t("archive.failed"));
    } finally {
      setArchiveBusy(false);
    }
  }, [archiveBusy, archiving, paseo, t]);

  const movingBlocked = useMemo(() => {
    if (!moving) return new Set<string>();
    const blocked = new Set<string>();
    let frontier = [moving.path];
    while (frontier.length > 0) {
      const next: string[] = [];
      for (const [path, parent] of parentByPath) {
        if (parent && frontier.includes(parent) && !blocked.has(path)) {
          blocked.add(path);
          next.push(path);
        }
      }
      frontier = next;
    }
    return blocked;
  }, [moving, parentByPath]);

  const movingCandidates = useMemo(
    () => (moving ? fullRows.filter((row) => row.path !== moving.path) : []),
    [fullRows, moving],
  );

  return (
    <View ref={viewportRef} onLayout={measureViewport} style={{ flex: 1 }}>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 16 }}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
      >
        <Text
          style={{
            paddingHorizontal: 16,
            paddingTop: 10,
            paddingBottom: 6,
            fontSize: 11.5,
            fontWeight: "500",
            color: theme.colors.foregroundMuted,
            opacity: 0.72,
          }}
        >
          {t("view.sectionTitle")}
        </Text>

        {rows.length === 0 ? (
          <Text style={{ paddingHorizontal: 16, paddingVertical: 14, fontSize: 13, color: theme.colors.foregroundMuted }}>
            {t("empty")}
          </Text>
        ) : null}

        {rows.map((row, index) => (
          <ProjectSection
            key={row.path}
            row={row}
            label={values.labels[row.path]}
            first={index === 0}
            menuActive={menu?.path === row.path}
            collapsed={values.collapsed.includes(row.path)}
            hasChildren={hasChildren.has(row.path)}
            theme={theme}
            dark={dark}
            layout={layout}
            selectedWorkspaceKey={active.workspace?.key ?? null}
            sessionsFor={sessionsFor}
            isDragging={drag?.path === row.path}
            isDropTarget={hoverPath === row.path}
            onToggle={toggleCollapsed}
            onOpenProject={(ref) => navigation.openProject(ref)}
            onOpenWorkspace={(ref) => navigation.openWorkspace(ref)}
            onArchiveWorkspace={(ref, name, branch) => {
              setMenu(null);
              setArchiveError(null);
              setArchiving({ ref, name, branch });
            }}
            onCopySessionPath={handleCopySession}
            onMenu={openMenu}
            onRowRef={handleRowRef}
            onDragStart={beginDrag}
            onDragMove={moveDrag}
            onDragEnd={endDrag}
          />
        ))}

        {drag ? (
          <View
            style={{
              marginHorizontal: ROW_INSET,
              marginTop: 6,
              height: ROOT_ZONE_HEIGHT,
              borderRadius: 8,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: overRoot ? withAlpha(theme.colors.accent, 0.8) : theme.colors.border,
              backgroundColor: overRoot ? withAlpha(theme.colors.accent, 0.1) : "transparent",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                fontSize: 12,
                color: overRoot ? theme.colors.accent : theme.colors.foregroundMuted,
                fontWeight: overRoot ? "500" : "400",
              }}
            >
              {t("drag.dropRoot")}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 10,
          right: 0,
          top: 0,
          opacity: ghostOpacity,
          transform: [{ translateY: ghostY }],
        }}
      >
        {drag ? (
          <View
            style={{
              alignSelf: "flex-start",
              maxWidth: 210,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 8,
              backgroundColor: theme.colors.surface0,
              borderWidth: 1,
              borderColor: withAlpha(theme.colors.accent, 0.45),
              shadowColor: "#000000",
              shadowOpacity: dark ? 0.5 : 0.16,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 4 },
              elevation: 10,
            }}
          >
            <ProjectGlyph label={values.labels[drag.path]} dark={dark} size={15} />
            <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: "500", color: theme.colors.foreground }}>
              {drag.name}
            </Text>
          </View>
        ) : null}
      </Animated.View>

      {menu ? (
        <RowActionMenu
          theme={theme}
          dark={dark}
          top={menu.top}
          isNested={(parentByPath.get(menu.path) ?? null) !== null}
          onNewWorkspace={() => {
            const target = menu.ref;
            setMenu(null);
            navigation.openProject(target);
          }}
          onEdit={() => {
            setEditing({ path: menu.path, fallbackName: menu.fallbackName });
            setMenu(null);
          }}
          onMove={() => {
            const display = values.labels[menu.path]?.name ?? menu.fallbackName;
            setMoving({ path: menu.path, name: display });
            setMenu(null);
          }}
          onMoveToRoot={() => {
            applyReparent(menu.path, null);
            setMenu(null);
          }}
          onRemove={() => {
            const display = values.labels[menu.path]?.name ?? menu.fallbackName;
            setRemoveError(null);
            setRemoving({
              path: menu.path,
              name: display,
              ref: menu.ref,
              workspaceCount: menu.workspaceCount,
              hasChildren: hasChildren.has(menu.path),
            });
            setMenu(null);
          }}
          onClose={() => setMenu(null)}
        />
      ) : null}

      <EditProjectModal
        open={editing !== null}
        theme={theme}
        dark={dark}
        path={editing?.path ?? ""}
        fallbackName={editing?.fallbackName ?? ""}
        label={editing ? values.labels[editing.path] : undefined}
        onSave={(next) => {
          if (editing) saveLabel(editing.path, next);
          setEditing(null);
        }}
        onClose={() => setEditing(null)}
      />

      <MoveProjectModal
        open={moving !== null}
        theme={theme}
        dark={dark}
        name={moving?.name ?? ""}
        labels={values.labels}
        candidates={movingCandidates}
        currentParent={moving ? parentByPath.get(moving.path) ?? null : null}
        blocked={movingBlocked}
        onPick={(target) => {
          if (moving) applyReparent(moving.path, target);
          setMoving(null);
        }}
        onClose={() => setMoving(null)}
      />

      <DeleteProjectModal
        open={removing !== null}
        theme={theme}
        dark={dark}
        name={removing?.name ?? ""}
        path={removing?.path ?? ""}
        label={removing ? values.labels[removing.path] : undefined}
        workspaceCount={removing?.workspaceCount ?? 0}
        hasChildren={removing?.hasChildren ?? false}
        busy={removeBusy}
        error={removeError}
        onConfirm={() => void confirmRemoveProject()}
        onClose={() => {
          if (!removeBusy) {
            setRemoving(null);
            setRemoveError(null);
          }
        }}
      />

      <ArchiveWorkspaceModal
        open={archiving !== null}
        theme={theme}
        dark={dark}
        name={archiving?.name ?? ""}
        branch={archiving?.branch ?? null}
        busy={archiveBusy}
        error={archiveError}
        onConfirm={() => void confirmArchiveWorkspace()}
        onClose={() => {
          if (!archiveBusy) {
            setArchiving(null);
            setArchiveError(null);
          }
        }}
      />

      <SessionPickerModal
        open={sessionPicker !== null}
        theme={theme}
        dark={dark}
        workspaceName={sessionPicker?.name ?? ""}
        sessions={sessionPicker?.sessions ?? EMPTY_SESSIONS}
        onClose={() => setSessionPicker(null)}
      />
    </View>
  );
}
