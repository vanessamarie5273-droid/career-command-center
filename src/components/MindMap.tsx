"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { nodeKeys, parseOutline, toMermaid, type MapNode } from "@/lib/mindmap";

// Depth colours, high contrast and tinted to match the app (no white boxes): root, branch, topic, detail.
const NODE = [
  "bg-gradient-to-br from-[#5D36FF] to-[#7458FF] text-white font-semibold text-[15px] ring-[#3b1fc4]",
  "bg-[#ddd3ff] text-[#1e1060] font-semibold ring-[#7458FF]",
  "bg-[#f6d6fb] text-[#3d0a4a] ring-[#c25bd9]",
  "bg-[#cdeedd] text-[#053b2a] ring-[#3fae7a]",
];
const LINE = ["#7458FF", "#7458FF", "#c25bd9", "#3fae7a"];

/** "Metric: $8.5M" reads as a bold label and its detail; the root and branches stay whole. */
function Label({ text, depth }: { text: string; depth: number }) {
  const i = text.indexOf(": ");
  if (depth < 2 || i < 1 || i > 40) return <>{text}</>;
  return <><span className="font-semibold">{text.slice(0, i)}:</span> {text.slice(i + 2)}</>;
}

function Branch({ node, k, depth, closed, toggle }: { node: MapNode; k: string; depth: number; closed: Set<string>; toggle: (k: string) => void }) {
  const open = !closed.has(k);
  const kids = node.children;
  return (
    <div className="flex items-center" data-k={k}>
      <div className={`${depth === 0 ? "max-w-[240px]" : "max-w-[340px]"} rounded-lg px-3 py-2 text-[14px] leading-snug shadow-sm ring-1 ${NODE[Math.min(depth, 3)]}`}><Label text={node.label} depth={depth} /></div>
      {kids.length > 0 && (
        <button type="button" onClick={() => toggle(k)} aria-expanded={open} aria-label={open ? `Collapse ${node.label}` : `Expand ${node.label}`} title={open ? "Collapse" : `Expand (${kids.length})`}
          className="relative z-[1] -ml-1 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-[#3b1fc4] px-1 text-[12px] font-bold text-white ring-2 ring-[#efe9ff] hover:bg-[#5D36FF]">
          {open ? "‹" : <>{kids.length}›</>}
        </button>
      )}
      {open && kids.length > 0 && (
        <div className="mm-kids" style={{ ["--mm-line" as string]: LINE[Math.min(depth + 1, 3)] }}>
          {kids.map((c, i) => <div key={i} className="mm-kid"><Branch node={c} k={`${k}.${i}`} depth={depth + 1} closed={closed} toggle={toggle} /></div>)}
        </div>
      )}
    </div>
  );
}

/** The saved outline drawn as a mind map that opens to the right, with collapsible branches and a Mermaid copy. */
export default function MindMap({ outline }: { outline: string }) {
  const tree = useMemo(() => parseOutline(outline), [outline]);
  // In the card it opens on the main branches so it fits; full screen opens everything.
  const mainOnly = (t: MapNode | null) => new Set(t ? nodeKeys(t).filter((k) => k.split(".").length === 2) : []);
  const [closed, setClosed] = useState<Set<string>>(() => mainOnly(tree));
  const [full, setFull] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { setClosed(mainOnly(tree)); }, [tree]);
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [full]);
  if (!tree) return <p className="text-ink-3">This mind map is empty.</p>;

  // In the card, opening a main branch folds the others so the map stays readable; full screen leaves them alone.
  // The newly opened branch is then scrolled into view.
  const toggle = (k: string) => {
    const opening = closed.has(k);
    setClosed((s) => {
      const n = new Set(s);
      if (!opening) { n.add(k); return n; }
      n.delete(k);
      if (!full && k.split(".").length === 2) for (const o of mainOnly(tree)) if (o !== k) n.add(o);
      return n;
    });
    if (opening) setTimeout(() => box.current?.querySelector(`[data-k="${k}"]`)?.scrollIntoView({ block: "nearest", inline: "start", behavior: "smooth" }), 50);
  };
  const branchesOnly = () => setClosed(mainOnly(tree));
  const copy = async (what: "mermaid" | "outline") => {
    await navigator.clipboard.writeText(what === "mermaid" ? toMermaid(tree) : outline);
    setCopied(what); setTimeout(() => setCopied(null), 1600);
  };

  const tools = (
    <div className="flex flex-wrap items-center gap-2">
      <button className="btn-ghost btn-sm" onClick={() => setClosed(new Set())}>Expand all</button>
      <button className="btn-ghost btn-sm" onClick={branchesOnly}>Main branches only</button>
      <button className="btn-ghost btn-sm" onClick={() => copy("mermaid")}>{copied === "mermaid" ? "Copied" : "Copy Mermaid code"}</button>
      <button className="btn-ghost btn-sm" onClick={() => { if (!full) setClosed(new Set()); setFull(!full); }}>{full ? "Close full screen" : "Full screen"}</button>
    </div>
  );
  const map = <div className="w-max p-4"><Branch node={tree} k="0" depth={0} closed={closed} toggle={toggle} /></div>;

  if (full) return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#efe9ff]" role="dialog" aria-label="Mind map, full screen">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d6cbff] bg-[#ddd3ff] px-4 py-3">
        <div className="font-semibold text-[#1e1060]">{tree.label}</div>{tools}
      </div>
      <div ref={box} className="flex-1 overflow-auto">{map}</div>
    </div>
  );
  return (
    <div className="space-y-2">
      {tools}
      <div ref={box} className="max-h-[720px] overflow-auto rounded-lg [contain:inline-size] bg-[#efe9ff] ring-1 ring-[#d6cbff]">{map}</div>
      <p className="text-[13px] text-ink-3">Click a circle to open or fold a branch, or open everything in Full screen. Copy Mermaid code pastes into any Mermaid editor and opens to the right there too.</p>
    </div>
  );
}
