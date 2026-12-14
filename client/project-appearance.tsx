import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginSidebarViewProps, ProjectRef } from "@getpaseo/plugin/client";
import { useProject, useTranslation } from "@getpaseo/plugin/client";
import { Icon, Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { nestedProjectsMessages } from "./i18n";
import type { NestedProjectsLabel } from "../shared/settings";
import type { ProjectRow } from "./project-nesting";

export type SidebarTheme = PluginSidebarViewProps["theme"];

/** Single-row curated set of crisp linear Lucide icons matching Qoder's aesthetic. */
export const PROJECT_ICONS = [
  "Folder",
  "Coffee",
  "Terminal",
  "Code2",
  "FlaskConical",
  "Bot",
  "Bell",
  "Cpu",
  "Rocket",
  "BookOpen",
  "Sparkles",
] as const;

/** Natural, balanced icon palette inspired by Qoder's workspace color picker. */
export const PROJECT_COLORS = [
  "#2F6B4F",
  "#439A58",
  "#2F7CF6",
  "#E5A93B",
  "#E05252",
  "#D9468F",
  "#5B5CE6",
  "#E67E33",
  "#2AA889",
  "#7C8594",
  "#1E293B",
  "#9B7BF4",
] as const;

export function lastSegment(path: string): string {
  const index = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return (index >= 0 ? path.slice(index + 1) : path) || path;
}

export function parseHex(hex: string): { r: number; g: number; b: number } | null {
  const value = hex.replace("#", "");
  if (value.length !== 6) return null;
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
  return { r, g, b };
}

export function isDarkTheme(theme: SidebarTheme): boolean {
  const rgb = parseHex(theme.colors.surface0);
  if (!rgb) return false;
  return (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255 < 0.5;
}

export function withAlpha(hex: string, alpha: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

export function overlayFill(dark: boolean, kind: "hover" | "selected"): string {
  if (dark) return kind === "hover" ? "rgba(255, 255, 255, 0.06)" : "rgba(255, 255, 255, 0.11)";
  return kind === "hover" ? "rgba(0, 0, 0, 0.048)" : "rgba(0, 0, 0, 0.08)";
}

/** Default sage/forest green icon tint matching Qoder's clean folder list. */
export function defaultGlyphColor(dark: boolean): string {
  return dark ? "#76A88D" : PROJECT_COLORS[0];
}

/** Renders the project's linear Lucide icon (or legacy emoji if previously saved). */
export function ProjectGlyph({
  label,
  dark,
  size = 16,
}: {
  label?: NestedProjectsLabel;
  dark: boolean;
  size?: number;
}) {
  if (label?.emoji && !label.icon) {
    return (
      <View style={{ width: size + 2, height: size + 2, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontSize: Math.max(11, Math.round(size * 0.85)), lineHeight: size + 2 }}>
          {label.emoji}
        </Text>
      </View>
    );
  }
  const iconName = label?.icon ?? "Folder";
  const tint = label?.color ?? defaultGlyphColor(dark);
  return (
    <View style={{ width: size + 2, height: size + 2, alignItems: "center", justifyContent: "center" }}>
      <Icon name={iconName} size={size} color={tint} />
    </View>
  );
}

function IconTile({
  name,
  selected,
  activeColor,
  theme,
  dark,
  onPress,
}: {
  name: string;
  selected: boolean;
  activeColor: string;
  theme: SidebarTheme;
  dark: boolean;
  onPress: () => void;
}) {
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected }}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        width: 34,
        height: 34,
        borderRadius: 8,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: selected ? 1.5 : 1,
        borderColor: selected
          ? activeColor
          : hover
            ? theme.colors.border
            : withAlpha(theme.colors.border, 0.55),
        backgroundColor: selected
          ? withAlpha(activeColor, dark ? 0.16 : 0.08)
          : pressed || hover
            ? overlayFill(dark, "hover")
            : "transparent",
      })}
    >
      <Icon name={name} size={16} color={selected ? activeColor : theme.colors.foregroundMuted} />
    </Pressable>
  );
}

export function GhostButton({
  label,
  icon,
  theme,
  dark,
  disabled = false,
  onPress,
}: {
  label: string;
  icon?: ReactNode;
  theme: SidebarTheme;
  dark: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        height: 34,
        paddingHorizontal: icon ? 10 : 14,
        borderRadius: 8,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        opacity: disabled ? 0.5 : 1,
        backgroundColor: pressed ? overlayFill(dark, "selected") : hover ? overlayFill(dark, "hover") : "transparent",
      })}
    >
      {icon}
      <Text style={{ fontSize: 13.5, color: theme.colors.foregroundMuted }}>{label}</Text>
    </Pressable>
  );
}

function ColorSwatch({
  hex,
  label,
  selected,
  theme,
  onPress,
}: {
  hex: string;
  label: string;
  selected: boolean;
  theme: SidebarTheme;
  onPress: () => void;
}) {
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={{
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: selected ? 1.5 : 1,
        borderColor: selected ? hex : hover ? theme.colors.border : "transparent",
      }}
    >
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: 9,
          backgroundColor: hex,
        }}
      />
    </Pressable>
  );
}

export function EditProjectModal({
  open,
  theme,
  dark,
  path,
  fallbackName,
  label,
  onSave,
  onClose,
}: {
  open: boolean;
  theme: SidebarTheme;
  dark: boolean;
  path: string;
  fallbackName: string;
  label?: NestedProjectsLabel;
  onSave: (next: NestedProjectsLabel | null) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation(nestedProjectsMessages);
  const [name, setName] = useState(label?.name ?? "");
  const [icon, setIcon] = useState(label?.icon ?? "Folder");
  const [color, setColor] = useState(label?.color ?? "");
  const [inputFocused, setInputFocused] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(label?.name ?? "");
    setIcon(label?.icon ?? "Folder");
    // Normalize legacy colors outside the current palette to default unless user picks one.
    const saved = label?.color ?? "";
    const inPalette = (PROJECT_COLORS as readonly string[]).includes(saved);
    setColor(inPalette ? saved : "");
  }, [open, label, path]);

  const previewName = name.trim().length > 0 ? name.trim() : fallbackName;
  const activeColor = color || defaultGlyphColor(dark);
  const hasOverrides = Boolean(label?.name || label?.icon || label?.emoji || label?.color);
  const previewLabel = useMemo<NestedProjectsLabel>(
    () => ({
      ...(icon !== "Folder" ? { icon } : {}),
      ...(color ? { color } : {}),
    }),
    [icon, color],
  );

  const submit = () => {
    const next: NestedProjectsLabel = {};
    const trimmed = name.trim();
    if (trimmed.length > 0 && trimmed !== fallbackName) next.name = trimmed;
    if (icon && icon !== "Folder") next.icon = icon;
    if (color.length > 0 && color !== PROJECT_COLORS[0]) next.color = color;
    onSave(Object.keys(next).length > 0 ? next : null);
  };

  return (
    <Modal title={t("menu.editTitle")} open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Modal.Content contentContainerStyle={{ padding: 22, gap: 18 }}>
        {/* Live preview card */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 14,
            paddingVertical: 11,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: withAlpha(theme.colors.border, 0.7),
          }}
        >
          <ProjectGlyph label={previewLabel} dark={dark} size={18} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text
              numberOfLines={1}
              style={{ fontSize: 14, fontWeight: "500", color: theme.colors.foreground }}
            >
              {previewName}
            </Text>
            <Text
              numberOfLines={1}
              ellipsizeMode="head"
              style={{ fontSize: 11.5, color: theme.colors.foregroundMuted }}
            >
              {path}
            </Text>
          </View>
        </View>

        {/* Name field */}
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: "500", color: theme.colors.foreground }}>
            {t("label.name")}
          </Text>
          <TextInput
            value={name}
            onChangeText={setName}
            onFocus={() => setInputFocused(true)}
            onBlur={() => setInputFocused(false)}
            placeholder={t("label.namePlaceholder")}
            placeholderTextColor={withAlpha(theme.colors.foregroundMuted, 0.7)}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={60}
            returnKeyType="done"
            onSubmitEditing={submit}
            style={{
              height: 38,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: inputFocused ? activeColor : theme.colors.border,
              paddingHorizontal: 12,
              paddingVertical: 0,
              fontSize: 13.5,
              color: theme.colors.foreground,
              backgroundColor: theme.colors.surface0,
            }}
          />
        </View>

        {/* Single-row icon picker */}
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: "500", color: theme.colors.foreground }}>
            {t("label.icon")}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {PROJECT_ICONS.map((candidate) => (
              <IconTile
                key={candidate}
                name={candidate}
                selected={icon === candidate}
                activeColor={activeColor}
                theme={theme}
                dark={dark}
                onPress={() => setIcon(candidate)}
              />
            ))}
          </View>
        </View>

        {/* Color swatches with outer ring selection like Qoder */}
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: "500", color: theme.colors.foreground }}>
            {t("label.color")}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            {PROJECT_COLORS.map((candidate, index) => {
              const isDefault = index === 0;
              const selected = isDefault ? color === "" || color === candidate : color === candidate;
              const swatchHex = isDefault ? defaultGlyphColor(dark) : candidate;
              return (
                <ColorSwatch
                  key={candidate}
                  hex={swatchHex}
                  label={isDefault ? t("label.colorAuto") : candidate}
                  selected={selected}
                  theme={theme}
                  onPress={() => setColor(isDefault ? "" : candidate)}
                />
              );
            })}
          </View>
        </View>

        {/* Footer actions */}
        <View style={{ flexDirection: "row", alignItems: "center", paddingTop: 6, gap: 8 }}>
          {hasOverrides ? (
            <GhostButton
              label={t("label.reset")}
              icon={<Icon name="RotateCcw" size={13} color={theme.colors.foregroundMuted} />}
              theme={theme}
              dark={dark}
              onPress={() => onSave(null)}
            />
          ) : null}
          <View style={{ flex: 1 }} />
          <GhostButton label={t("label.cancel")} theme={theme} dark={dark} onPress={onClose} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("label.save")}
            onPress={submit}
            style={({ pressed }) => ({
              height: 34,
              paddingHorizontal: 18,
              borderRadius: 8,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: theme.colors.accent,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: theme.colors.accentForeground }}>
              {t("label.save")}
            </Text>
          </Pressable>
        </View>
      </Modal.Content>
    </Modal>
  );
}

function MoveCandidateRow({
  row,
  label,
  filter,
  theme,
  dark,
  current,
  blocked,
  onPick,
}: {
  row: ProjectRow<ProjectRef>;
  label?: NestedProjectsLabel;
  filter: string;
  theme: SidebarTheme;
  dark: boolean;
  current: boolean;
  blocked: boolean;
  onPick: () => void;
}) {
  const { t } = useTranslation(nestedProjectsMessages);
  const project = useProject(row.refs[0]);
  const [hover, setHover] = useState(false);
  const name = label?.name ?? project?.displayName ?? lastSegment(row.path);
  if (filter.length > 0 && !`${name.toLowerCase()} ${row.path.toLowerCase()}`.includes(filter)) {
    return null;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("menu.nest", { name })}
      accessibilityState={{ disabled: blocked, selected: current }}
      disabled={blocked}
      onPress={onPick}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        height: 36,
        borderRadius: 8,
        paddingLeft: 10 + Math.min(row.depth, 5) * 16,
        paddingRight: 10,
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        opacity: blocked ? 0.36 : 1,
        backgroundColor: current
          ? withAlpha(theme.colors.accent, dark ? 0.16 : 0.1)
          : pressed || hover
            ? overlayFill(dark, "hover")
            : "transparent",
      })}
    >
      <ProjectGlyph label={label} dark={dark} size={15} />
      <Text
        numberOfLines={1}
        style={{
          flex: 1,
          fontSize: 13.5,
          color: current ? theme.colors.accent : theme.colors.foreground,
          fontWeight: current ? "500" : "400",
        }}
      >
        {name}
      </Text>
      {current ? <Icon name="Check" size={14} color={theme.colors.accent} /> : null}
    </Pressable>
  );
}

export function MoveProjectModal({
  open,
  theme,
  dark,
  name,
  labels,
  candidates,
  currentParent,
  blocked,
  onPick,
  onClose,
}: {
  open: boolean;
  theme: SidebarTheme;
  dark: boolean;
  name: string;
  labels: Readonly<Record<string, NestedProjectsLabel>>;
  candidates: readonly ProjectRow<ProjectRef>[];
  currentParent: string | null;
  blocked: ReadonlySet<string>;
  onPick: (target: string | null) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation(nestedProjectsMessages);
  const [filter, setFilter] = useState("");
  const [rootHover, setRootHover] = useState(false);
  const trimmed = filter.trim().toLowerCase();
  const rootCurrent = currentParent === null;

  useEffect(() => {
    if (open) setFilter("");
  }, [open]);

  const hasMatches =
    trimmed.length === 0 ||
    candidates.some((candidate) => {
      const labelName = labels[candidate.path]?.name ?? "";
      return `${labelName.toLowerCase()} ${lastSegment(candidate.path).toLowerCase()} ${candidate.path.toLowerCase()}`.includes(
        trimmed,
      );
    });

  return (
    <Modal title={t("menu.moveTitle", { name })} open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Modal.Content contentContainerStyle={{ padding: 18, gap: 10 }}>
        {candidates.length > 4 ? (
          <View
            style={{
              height: 36,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
              paddingHorizontal: 10,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
            <TextInput
              value={filter}
              onChangeText={setFilter}
              placeholder={t("menu.filter")}
              placeholderTextColor={withAlpha(theme.colors.foregroundMuted, 0.7)}
              autoCapitalize="none"
              autoCorrect={false}
              style={{
                flex: 1,
                height: 34,
                paddingVertical: 0,
                fontSize: 13,
                color: theme.colors.foreground,
              }}
            />
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={rootCurrent ? t("menu.rootCurrent") : t("menu.root")}
          accessibilityState={{ selected: rootCurrent, disabled: rootCurrent }}
          disabled={rootCurrent}
          onPress={() => onPick(null)}
          onHoverIn={() => setRootHover(true)}
          onHoverOut={() => setRootHover(false)}
          style={({ pressed }) => ({
            height: 36,
            borderRadius: 8,
            paddingHorizontal: 10,
            flexDirection: "row",
            alignItems: "center",
            gap: 9,
            backgroundColor: rootCurrent
              ? withAlpha(theme.colors.accent, dark ? 0.16 : 0.1)
              : pressed || rootHover
                ? overlayFill(dark, "hover")
                : "transparent",
          })}
        >
          <Icon
            name="CornerLeftUp"
            size={15}
            color={rootCurrent ? theme.colors.accent : theme.colors.foregroundMuted}
          />
          <Text
            style={{
              flex: 1,
              fontSize: 13.5,
              color: rootCurrent ? theme.colors.accent : theme.colors.foreground,
              fontWeight: rootCurrent ? "500" : "400",
            }}
          >
            {rootCurrent ? t("menu.rootCurrent") : t("menu.root")}
          </Text>
          {rootCurrent ? <Icon name="Check" size={14} color={theme.colors.accent} /> : null}
        </Pressable>

        <View style={{ height: 1, backgroundColor: withAlpha(theme.colors.border, 0.7) }} />

        <View style={{ gap: 2 }}>
          {candidates.map((candidate) => (
            <MoveCandidateRow
              key={candidate.path}
              row={candidate}
              label={labels[candidate.path]}
              filter={trimmed}
              theme={theme}
              dark={dark}
              current={currentParent === candidate.path}
              blocked={blocked.has(candidate.path)}
              onPick={() => onPick(candidate.path)}
            />
          ))}
          {!hasMatches ? (
            <Text
              style={{
                paddingHorizontal: 10,
                paddingVertical: 14,
                fontSize: 13,
                color: theme.colors.foregroundMuted,
                textAlign: "center",
              }}
            >
              {t("menu.noMatch")}
            </Text>
          ) : null}
        </View>
      </Modal.Content>
    </Modal>
  );
}

/**
 * 移除项目的居中二次确认弹窗：明确告知仅移除 Paseo 注册记录，不删除磁盘本地文件夹。
 */
export function DeleteProjectModal({
  open,
  theme,
  dark,
  name,
  path,
  label,
  workspaceCount,
  hasChildren,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  theme: SidebarTheme;
  dark: boolean;
  name: string;
  path: string;
  label?: NestedProjectsLabel;
  workspaceCount: number;
  hasChildren: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation(nestedProjectsMessages);
  const description =
    workspaceCount > 0
      ? t("remove.description", { name, count: workspaceCount })
      : t("remove.descriptionEmpty", { name });

  return (
    <Modal title={t("remove.title")} open={open} onOpenChange={(isOpen) => !isOpen && !busy && onClose()}>
      <Modal.Content contentContainerStyle={{ padding: 22, gap: 16 }}>
        {/* 目标项目信息卡片 */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 14,
            paddingVertical: 11,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: withAlpha(theme.colors.border, 0.7),
          }}
        >
          <ProjectGlyph label={label} dark={dark} size={18} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: "500", color: theme.colors.foreground }}>
              {name}
            </Text>
            <Text
              numberOfLines={1}
              ellipsizeMode="head"
              style={{ fontSize: 11.5, color: theme.colors.foregroundMuted }}
            >
              {path}
            </Text>
          </View>
        </View>

        <Text style={{ fontSize: 13.5, lineHeight: 20, color: theme.colors.foreground }}>
          {description}
        </Text>

        {hasChildren ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 8,
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderRadius: 8,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: withAlpha(theme.colors.border, 0.6),
            }}
          >
            <View style={{ paddingTop: 2 }}>
              <Icon name="Info" size={14} color={theme.colors.foregroundMuted} />
            </View>
            <Text style={{ flex: 1, fontSize: 12.5, lineHeight: 18, color: theme.colors.foregroundMuted }}>
              {t("remove.childrenHint")}
            </Text>
          </View>
        ) : null}

        {error ? (
          <View
            style={{
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderRadius: 8,
              backgroundColor: withAlpha(theme.colors.statusDanger, dark ? 0.18 : 0.1),
              borderWidth: 1,
              borderColor: withAlpha(theme.colors.statusDanger, 0.4),
            }}
          >
            <Text style={{ fontSize: 12.5, lineHeight: 18, color: theme.colors.statusDanger }}>
              {error}
            </Text>
          </View>
        ) : null}

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", paddingTop: 4, gap: 8 }}>
          <GhostButton label={t("label.cancel")} theme={theme} dark={dark} disabled={busy} onPress={onClose} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={busy ? t("remove.removing") : t("remove.confirm")}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={onConfirm}
            style={({ pressed }) => ({
              height: 34,
              paddingHorizontal: 16,
              borderRadius: 8,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              backgroundColor: theme.colors.statusDanger,
              opacity: busy ? 0.6 : pressed ? 0.85 : 1,
            })}
          >
            <Icon name="Trash2" size={14} color="#FFFFFF" />
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: "#FFFFFF" }}>
              {busy ? t("remove.removing") : t("remove.confirm")}
            </Text>
          </Pressable>
        </View>
      </Modal.Content>
    </Modal>
  );
}

/**
 * 归档工作区的居中确认弹窗：保留本地文件与未提交改动，仅在侧边栏隐藏。
 */
export function ArchiveWorkspaceModal({
  open,
  theme,
  dark,
  name,
  branch,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  theme: SidebarTheme;
  dark: boolean;
  name: string;
  branch: string | null;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation(nestedProjectsMessages);
  return (
    <Modal title={t("archive.title")} open={open} onOpenChange={(isOpen) => !isOpen && !busy && onClose()}>
      <Modal.Content contentContainerStyle={{ padding: 22, gap: 16 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 14,
            paddingVertical: 11,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: withAlpha(theme.colors.border, 0.7),
          }}
        >
          <Icon name="Archive" size={16} color={theme.colors.foregroundMuted} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: "500", color: theme.colors.foreground }}>
              {name}
            </Text>
            {branch ? (
              <Text numberOfLines={1} style={{ fontSize: 11.5, color: theme.colors.foregroundMuted }}>
                {branch}
              </Text>
            ) : null}
          </View>
        </View>

        <Text style={{ fontSize: 13.5, lineHeight: 20, color: theme.colors.foreground }}>
          {t("archive.description", { name })}
        </Text>

        {error ? (
          <View
            style={{
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderRadius: 8,
              backgroundColor: withAlpha(theme.colors.statusDanger, dark ? 0.18 : 0.1),
              borderWidth: 1,
              borderColor: withAlpha(theme.colors.statusDanger, 0.4),
            }}
          >
            <Text style={{ fontSize: 12.5, lineHeight: 18, color: theme.colors.statusDanger }}>
              {error}
            </Text>
          </View>
        ) : null}

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", paddingTop: 4, gap: 8 }}>
          <GhostButton label={t("label.cancel")} theme={theme} dark={dark} disabled={busy} onPress={onClose} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={busy ? t("archive.archiving") : t("archive.confirm")}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={onConfirm}
            style={({ pressed }) => ({
              height: 34,
              paddingHorizontal: 16,
              borderRadius: 8,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              backgroundColor: theme.colors.accent,
              opacity: busy ? 0.6 : pressed ? 0.85 : 1,
            })}
          >
            <Icon name="Archive" size={14} color={theme.colors.accentForeground} />
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: theme.colors.accentForeground }}>
              {busy ? t("archive.archiving") : t("archive.confirm")}
            </Text>
          </Pressable>
        </View>
      </Modal.Content>
    </Modal>
  );
}
