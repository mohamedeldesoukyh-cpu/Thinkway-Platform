import { Maximize2, Minimize2, Minus, X } from "lucide-react";
import { closeDocumentPreview } from "@/lib/navigation/preview-navigation";

export function PreviewWindowControls({ maximized, onToggle, onClose, closeHref, minimized, onMinimize, blueHeader }: {
  maximized: boolean; onToggle: () => void; onClose?: () => void; closeHref?: string;
  minimized?: boolean; onMinimize?: () => void;
  blueHeader?: boolean;
}) {
  const style = { display: "inline-flex", alignItems: "center", justifyContent: "center", width: 34, height: 32, flexShrink: 0, border: blueHeader ? "1px solid #a8c4ff72" : "1px solid #bdced7", borderRadius: 5, background: blueHeader ? "#ffffff15" : "#fff", color: blueHeader ? "#fff" : "#17384a", cursor: "pointer" } as const;
  const closeStyle = blueHeader
    ? { ...style, borderColor: "#ff9ea481", background: "#ff6e751f", color: "#ffadb1" }
    : { ...style, color: "#c62828" };
  return <div role="group" aria-label="Preview window controls" style={{ display: "flex", gap: 6, flexShrink: 0 }}>
    {onMinimize && <button type="button" style={style} onClick={onMinimize} title="Minimize preview" aria-label="Minimize preview" aria-pressed={minimized}><Minus size={16}/></button>}
    <button type="button" style={style} onClick={onToggle} title={maximized && !minimized ? "Restore preview" : "Maximize preview"} aria-label={maximized && !minimized ? "Restore preview" : "Maximize preview"}>
      {maximized && !minimized ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}
    </button>
    {closeHref ? <button type="button" onClick={() => closeDocumentPreview(closeHref)} style={closeStyle} title="Close preview" aria-label="Close preview"><X size={18}/></button>
      : <button type="button" style={closeStyle} onClick={onClose} title="Close preview" aria-label="Close preview"><X size={18}/></button>}
  </div>;
}
