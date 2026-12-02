// Interview-prep mind map: a plain indented outline (what the model writes and what is saved), parsed into a tree
// that the app draws left to right, and turned into Mermaid flowchart code she can paste anywhere.
// No server imports: the client component uses these too.

export type MapNode = { label: string; children: MapNode[] };

/** Parses "Root\n- Branch\n  - Leaf" (two-space indents; "-", "*" or "•" bullets) into a tree. The first unbulleted line is the root. */
export function parseOutline(text: string): MapNode | null {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  if (!lines.length) return null;
  const clean = (s: string) => s.trim().replace(/^[-*•]\s*/, "").replace(/\*\*/g, "").replace(/^#+\s*/, "").trim();
  const firstBullet = lines.findIndex((l) => /^\s*[-*•]\s/.test(l));
  const rootLine = firstBullet === 0 ? null : lines[0];
  const root: MapNode = { label: clean(rootLine ?? "Interview prep"), children: [] };
  // Each open node with the indent it was written at; a line hangs under the nearest open node indented less than it.
  const stack: { indent: number; node: MapNode }[] = [{ indent: -1, node: root }];
  for (const line of lines.slice(rootLine === null ? 0 : 1)) {
    const label = clean(line);
    if (!label) continue;
    const indent = line.match(/^\s*/)![0].replace(/\t/g, "  ").length;
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    const node: MapNode = { label, children: [] };
    stack[stack.length - 1].node.children.push(node);
    stack.push({ indent, node });
  }
  return root;
}

/** The tree back as the outline text it is saved as. */
export function toOutline(root: MapNode): string {
  const out = [root.label];
  const walk = (n: MapNode, depth: number) => n.children.forEach((c) => { out.push(`${"  ".repeat(depth)}- ${c.label}`); walk(c, depth + 1); });
  walk(root, 0);
  return out.join("\n");
}

/** Every node's path key ("0", "0.2", "0.2.1"), for collapse state. */
export function nodeKeys(root: MapNode, key = "0", out: string[] = []): string[] {
  out.push(key);
  root.children.forEach((c, i) => nodeKeys(c, `${key}.${i}`, out));
  return out;
}

const mermaidText = (s: string) => s.replace(/"/g, "#quot;").replace(/[<>]/g, "").replace(/[\[\]{}]/g, (m) => (m === "[" || m === "{" ? "(" : ")"));

/** Mermaid flowchart that opens to the right, styled by depth like the map in the app. */
export function toMermaid(root: MapNode): string {
  const lines = ["flowchart LR"];
  const depthOf: string[][] = [[], [], [], []];
  let n = 0;
  const walk = (node: MapNode, depth: number): string => {
    const id = `n${n++}`;
    lines.push(`  ${id}["${mermaidText(node.label)}"]`);
    depthOf[Math.min(depth, 3)].push(id);
    for (const c of node.children) lines.push(`  ${id} --- ${walk(c, depth + 1)}`);
    return id;
  };
  walk(root, 0);
  const styles = [
    "fill:#5D36FF,stroke:#3b1fc4,color:#ffffff",
    "fill:#ddd3ff,stroke:#7458FF,color:#1e1060",
    "fill:#f6d6fb,stroke:#c25bd9,color:#3d0a4a",
    "fill:#cdeedd,stroke:#3fae7a,color:#053b2a",
  ];
  styles.forEach((s, i) => { if (depthOf[i].length) lines.push(`  classDef d${i} ${s}`, `  class ${depthOf[i].join(",")} d${i}`); });
  return lines.join("\n");
}

/** Keeps the tree, dropping nodes `drop` rejects; a branch whose children were all dropped goes too. */
export function pruneMap(root: MapNode, drop: (n: MapNode, path: MapNode[]) => boolean): { root: MapNode; dropped: string[] } {
  const dropped: string[] = [];
  const walk = (n: MapNode, path: MapNode[]): MapNode | null => {
    if (path.length && drop(n, path)) { dropped.push(n.label); return null; }
    const kids = n.children.map((c) => walk(c, [...path, n])).filter((c): c is MapNode => !!c);
    if (path.length && n.children.length && !kids.length) { dropped.push(n.label); return null; }
    return { label: n.label, children: kids };
  };
  return { root: walk(root, []) ?? { label: root.label, children: [] }, dropped };
}
