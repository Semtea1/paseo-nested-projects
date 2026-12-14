import type { PluginClientContext } from "@getpaseo/plugin/client";
import { NestedProjectsView } from "./client/nested-projects-view";
import { nestedProjectsMessages } from "./client/i18n";

/**
 * Adds "Nested projects" to Settings > Sidebar > Sidebar view. Projects whose
 * root folder sits inside another project's folder are shown as children, and
 * dragging one project onto another writes an override that survives restarts.
 */
export default function contribute(client: PluginClientContext) {
  return client.addSidebarView({
    id: "paseo-nested-projects",
    title: nestedProjectsMessages.message("view.title"),
    description: nestedProjectsMessages.message("view.description"),
    Component: NestedProjectsView,
  });
}
