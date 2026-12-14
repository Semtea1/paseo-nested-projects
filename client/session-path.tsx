import { useCallback, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useAgent, useAgents, useRpc, useTranslation, type AgentRef } from "@getpaseo/plugin/client";
import { Icon, Modal, copyText, useToast } from "@getpaseo/plugin/client/ui";
import { sessionPathRpc } from "../shared/rpc";
import { nestedProjectsMessages } from "./i18n";
import { GhostButton, overlayFill, withAlpha, type SidebarTheme } from "./project-appearance";

/**
 * 会话路径复制的统一入口：先向 daemon 请求该 agent 的转录文件路径，
 * 再写入本机剪贴板，并用 toast 说明结果（压缩转录、文件缺失等边界情况）。
 */
export function useCopySessionPath(): (agentId: string | null) => Promise<void> {
  const { t } = useTranslation(nestedProjectsMessages);
  const toast = useToast();
  const requestSessionPath = useRpc(sessionPathRpc);

  return useCallback(
    async (agentId: string | null) => {
      if (!agentId) {
        toast.show(t("session.noAgent"), { variant: "warning" });
        return;
      }
      let result;
      try {
        result = await requestSessionPath({ agentId });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("session.failed"));
        return;
      }

      if (result.path) {
        try {
          await copyText(result.path);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : t("session.failed"));
          return;
        }
        if (!result.exists) toast.show(t("session.copiedMissing"), { variant: "warning" });
        else if (result.compressed) toast.show(t("session.copiedCompressed"), { variant: "info" });
        else toast.show(t("session.copied"), { variant: "success" });
        return;
      }

      if (result.reason === "no-agent") toast.show(t("session.noAgent"), { variant: "warning" });
      else if (result.reason === "no-session") toast.show(t("session.noSession"), { variant: "warning" });
      else if (result.reason === "unsupported") {
        toast.show(t("session.unsupported", { provider: result.provider ?? "" }), { variant: "warning" });
      } else toast.error(result.error ?? t("session.failed"));
    },
    [requestSessionPath, t, toast],
  );
}

/** 工作区 → 该工作区下按最近活动倒序的会话（后台 helper 不参与）。 */
export function useSessionsByWorkspace(): ReadonlyMap<string, readonly AgentRef[]> {
  const groups = useAgents({
    where: (agent) => !agent.background,
    orderBy: ["lastActivityAt", "desc"],
    groupBy: (agent) => agent.workspace.key,
  });
  return useMemo(() => {
    const map = new Map<string, readonly AgentRef[]>();
    for (const group of groups) map.set(group.key, group.items);
    return map;
  }, [groups]);
}

function SessionRow({
  agentRef,
  theme,
  dark,
  disabled,
  onPick,
}: {
  agentRef: AgentRef;
  theme: SidebarTheme;
  dark: boolean;
  disabled: boolean;
  onPick: (agentRef: AgentRef) => void;
}) {
  const { t } = useTranslation(nestedProjectsMessages);
  const agent = useAgent(agentRef);
  const [hover, setHover] = useState(false);
  if (!agent) return null;
  const title = agent.title?.trim() || t("session.untitled");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("session.copyAgent", { name: title })}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => onPick(agentRef)}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: withAlpha(theme.colors.border, hover ? 0.9 : 0.6),
        backgroundColor: pressed || hover ? overlayFill(dark, "hover") : "transparent",
        opacity: disabled ? 0.6 : 1,
      })}
    >
      <Icon name="Copy" size={14} color={theme.colors.foregroundMuted} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: "500", color: theme.colors.foreground }}>
          {title}
        </Text>
        <Text numberOfLines={1} style={{ fontSize: 11.5, color: theme.colors.foregroundMuted }}>
          {agent.provider}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * 一个工作区存在多个会话时，让用户选择要复制的那一个；
 * 只有一个会话时由调用方直接复制，不弹此窗口。
 */
export function SessionPickerModal({
  open,
  theme,
  dark,
  workspaceName,
  sessions,
  onClose,
}: {
  open: boolean;
  theme: SidebarTheme;
  dark: boolean;
  workspaceName: string;
  sessions: readonly AgentRef[];
  onClose: () => void;
}) {
  const { t } = useTranslation(nestedProjectsMessages);
  const copySessionPath = useCopySessionPath();
  const [busy, setBusy] = useState(false);

  return (
    <Modal title={t("session.pickTitle")} open={open} onOpenChange={(isOpen) => !isOpen && !busy && onClose()}>
      <Modal.Content contentContainerStyle={{ padding: 22, gap: 14 }}>
        <Text style={{ fontSize: 13.5, lineHeight: 20, color: theme.colors.foreground }}>
          {t("session.pickDescription", { name: workspaceName })}
        </Text>
        <View style={{ gap: 6 }}>
          {sessions.map((agentRef) => (
            <SessionRow
              key={agentRef.key}
              agentRef={agentRef}
              theme={theme}
              dark={dark}
              disabled={busy}
              onPick={(picked) => {
                setBusy(true);
                void copySessionPath(picked.id).finally(() => {
                  setBusy(false);
                  onClose();
                });
              }}
            />
          ))}
        </View>
        <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
          <GhostButton label={t("label.cancel")} theme={theme} dark={dark} disabled={busy} onPress={onClose} />
        </View>
      </Modal.Content>
    </Modal>
  );
}
