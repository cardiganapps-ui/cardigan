import { useState } from "react";
import type { CSSProperties } from "react";
import { SegmentedControl } from "../components/SegmentedControl";
import { Notes } from "./Notes";
import { Documents } from "./Documents";

const TABS = [
  { k: "notas", l: "Notas" },
  { k: "documentos", l: "Documentos" },
];

export function Archivo() {
  const [tab, setTab] = useState("notas");

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      {/* On phones the top bar floats over the content. These tabs sit
          outside `.page`, so they clear it themselves; the page below
          then must not reserve the same height again. */}
      <div style={{ padding: "calc(var(--chrome-top-overlap, 0px) + 12px) 16px 0", flexShrink: 0 }}>
        <SegmentedControl items={TABS} value={tab} onChange={setTab} size="md" />
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", "--chrome-top-overlap": "0px" } as CSSProperties}>
        {tab === "notas" ? <Notes /> : <Documents />}
      </div>
    </div>
  );
}
