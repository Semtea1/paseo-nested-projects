/**
 * Runs the pure nesting logic against the cases this sidebar has actually met:
 * folder containment, pinning to the top level, and collapsing a subtree.
 * Compiled and run by `npm test`; not part of the shipped plugin.
 */
import {
  buildProjectRows,
  normalizeProjectPath,
  planReparent,
  pruneProjectFromLayout,
  resolveProjectParents,
  type NestingLayout,
} from "../client/project-nesting";

const paths = ["C:/dev/app", "C:/dev/shop", "C:/dev/shop/owl", "C:/dev/app/app-extra"];

function report(label: string, value: unknown) {
  console.log(label, JSON.stringify(value));
}

const empty: NestingLayout = { parents: {}, collapsed: [] };

const auto = resolveProjectParents(paths, {}, []);
report("auto-parents", [...auto.entries()]);

// owl sits inside 24_project by folders; asking for the top level must pin it.
const toRoot = planReparent({ dragged: "C:/dev/shop/owl", target: null, paths, layout: empty });
report("plan-to-root", toRoot);
if (!toRoot) throw new Error("expected a plan for moving owl to the top level");
const pinned = resolveProjectParents(paths, toRoot.parents, toRoot.roots);
report("pinned-parents", [...pinned.entries()]);
if (pinned.get("c:/dev/shop/owl") !== null) throw new Error("owl should be a root after pinning");

// Dropping it back under a project drops the pin.
const back = planReparent({
  dragged: "C:/dev/shop/owl",
  target: "C:/dev/shop",
  paths,
  layout: { parents: toRoot.parents, roots: toRoot.roots, collapsed: [] },
});
report("plan-back", back);
if (back === null) throw new Error("expected owl to nest again");
if (back.roots.includes("c:/dev/shop/owl")) throw new Error("pin should be dropped");

// A project at the top level that no folder contains is a no-op, not a pin.
const noPin = planReparent({ dragged: "C:/dev/app", target: null, paths, layout: empty });
report("plan-to-root-uncontained", noPin);
if (noPin !== null) throw new Error("an uncontained project already at the root needs no change");

// app-extra is a sibling, never a child of app.
if (auto.get(normalizeProjectPath("C:/dev/app/app-extra")) !== normalizeProjectPath("C:/dev/app")) {
  throw new Error("app-extra should nest under app");
}
const siblingTest = resolveProjectParents(["E:/dev/app", "E:/dev/app-extra"], {}, []);
report("sibling-parents", [...siblingTest.entries()]);
if (siblingTest.get("e:/dev/app-extra") !== null) throw new Error("app-extra must not nest under app");

// Collapsing a project hides its workspaces' rows and its subtree.
const rows = buildProjectRows(
  [{ key: "C:/dev/shop", refs: ["a"] }, { key: "C:/dev/shop/owl", refs: ["b"] }],
  { parents: {}, collapsed: ["c:/dev/shop"] },
);
report("collapsed-rows", rows.map((row) => [row.path, row.depth]));
if (rows.length !== 1) throw new Error("collapsed subtree should not emit rows");

// 移除项目后，应彻底清理其作为子项/父项、置顶、折叠与自定义外观的残留记录
const pruned = pruneProjectFromLayout(
  {
    parents: {
      "C:/dev/shop/owl": "C:/dev/shop",
      "C:/dev/app/app-extra": "C:/dev/app",
    },
    roots: ["C:/dev/shop"],
    collapsed: ["C:/dev/shop", "C:/dev/app"],
    labels: {
      "C:/dev/shop": { name: "旧项目", icon: "Rocket" },
      "C:/dev/app": { name: "保留项目" },
    },
  },
  "C:/dev/shop/",
);
report("pruned-layout", pruned);
if ("c:/dev/shop/owl" in pruned.parents) throw new Error("child reference to removed parent should be pruned");
if (!("c:/dev/app/app-extra" in pruned.parents)) throw new Error("unrelated parent mapping should be kept");
if (pruned.roots.length !== 0) throw new Error("removed project should be pruned from roots");
if (pruned.collapsed.includes("c:/dev/shop")) throw new Error("removed project should be pruned from collapsed");
if ("c:/dev/shop" in pruned.labels) throw new Error("removed project should be pruned from labels");
if (!("c:/dev/app" in pruned.labels)) throw new Error("unrelated label should be kept");

console.log("nesting-check: ok");
