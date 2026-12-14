import { useRef, useState } from "react";
import type { ArtSetKey, BedVariant, DesignState, FloorKey, PresetKey, SofaVariant, StyleKey, TableVariant, TimeKey } from "./types";
import { applyPreset } from "./state";
import { ART_LABELS, BED_LABELS, FLOOR_LABELS, SOFA_LABELS, STYLE_ORDER, STYLE_PRESETS, TABLE_LABELS, TIME_LABELS, WALL_SWATCHES } from "./presets";
import { ART_SETS, makeArtCanvas } from "./art";

export type RoomOption = { id: string; name: string };

export type PanelProps = {
  design: DesignState;
  onChange: (next: DesignState) => void;
  rooms: RoomOption[];
  onCopyLink: () => void | Promise<void>;
  onReset: () => void;
  onCustomArt?: (canvas: HTMLCanvasElement | null) => void;
  hasCustomArt?: boolean;
};

function downscaleToCanvas(img: HTMLImageElement, max = 512): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  return cv;
}

function Swatch(props: { c: string; label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" title={props.label} onClick={props.onClick}
      style={{
        width: 26, height: 26, borderRadius: 7, background: props.c, cursor: "pointer",
        border: props.active ? "2px solid var(--text-primary)" : "1px solid var(--border)",
        boxShadow: props.active ? "0 0 0 2px var(--bg-elevated) inset" : "none", padding: 0
      }} />
  );
}

function MiniPreview(props: { artKey: ArtSetKey }) {
  return (
    <canvas ref={(el) => {
      if (el) { const ctx = el.getContext("2d"); if (ctx) ART_SETS[props.artKey].draw(ctx, el.width, el.height, 7); }
    }} width={40} height={40} style={{ borderRadius: 6, border: "1px solid var(--border)", display: "block" }} />
  );
}

export default function RedesignPanel(props: PanelProps) {
  const { design, onChange, rooms } = props;
  const [open, setOpen] = useState(false);
  const [wallTarget, setWallTarget] = useState<string>("__all__");
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const doCopy = () => { Promise.resolve(props.onCopyLink()).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }); };

  const set = (patch: Partial<DesignState>) => onChange({ ...design, ...patch });
  const pickPreset = (k: PresetKey) => onChange(applyPreset(design, k));
  const pickWall = (hex: string) => {
    if (wallTarget === "__all__") set({ wall: hex });
    else set({ wallRooms: { ...design.wallRooms, [wallTarget]: hex } });
  };
  const clearRoomOverride = () => {
    if (wallTarget === "__all__") return;
    const next = { ...design.wallRooms }; delete next[wallTarget];
    set({ wallRooms: next });
  };

  const onFile = (file: File) => {
    setUploadErr(null);
    if (!file.type.startsWith("image/")) { setUploadErr("Escolha um ficheiro de imagem."); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const cv = downscaleToCanvas(img, 512);
      URL.revokeObjectURL(url);
      props.onCustomArt?.(cv);
      set({ artOn: true });
    };
    img.onerror = () => { setUploadErr("Não foi possível ler a imagem."); URL.revokeObjectURL(url); };
    img.src = url;
  };

  return (
    <div className="redesign-panel">
      <button type="button" className="redesign-panel-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>🎨 Redesenhar</span>
        <span className="redesign-panel-chev">{open ? "▾" : "▸"}</span>
      </button>
      {open ? (
        <div className="redesign-panel-body">
          <div className="redesign-group">
            <div className="redesign-group-label">Estilo</div>
            <div className="redesign-chip-row">
              <button type="button" className={"redesign-chip" + (design.preset === "original" ? " is-active" : "")} onClick={() => pickPreset("original")}>Original</button>
              {STYLE_ORDER.map((k: StyleKey) => (
                <button key={k} type="button" className={"redesign-chip" + (design.preset === k ? " is-active" : "")} onClick={() => pickPreset(k)}
                  style={design.preset === k ? { background: STYLE_PRESETS[k].accent, color: "#fff", borderColor: STYLE_PRESETS[k].accent } : undefined}>
                  {STYLE_PRESETS[k].label}
                </button>
              ))}
            </div>
          </div>

          <div className="redesign-group">
            <div className="redesign-group-label">Cor das paredes</div>
            <select className="select" value={wallTarget} onChange={(e) => setWallTarget(e.target.value)} style={{ marginBottom: 8 }}>
              <option value="__all__">Toda a casa</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}{design.wallRooms[r.id] ? " (personalizada)" : ""}</option>)}
            </select>
            <div className="redesign-swatch-grid">
              {WALL_SWATCHES.map((s) => (
                <Swatch key={s.c} c={s.c} label={s.label} active={(wallTarget === "__all__" ? design.wall : design.wallRooms[wallTarget]) === s.c} onClick={() => pickWall(s.c)} />
              ))}
              <label className="redesign-custom-color" title="Cor personalizada">
                <input type="color" value={(wallTarget === "__all__" ? design.wall : design.wallRooms[wallTarget]) || "#F5F2EC"} onChange={(e) => pickWall(e.target.value)} />
              </label>
            </div>
            {wallTarget !== "__all__" && design.wallRooms[wallTarget] ? <button type="button" className="redesign-link-btn" onClick={clearRoomOverride}>Repor cor desta divisão</button> : null}
          </div>

          <div className="redesign-group">
            <div className="redesign-group-label">Piso</div>
            <div className="redesign-chip-row">
              <button type="button" className={"redesign-chip" + (design.floor === "" ? " is-active" : "")} onClick={() => set({ floor: "" })}>Original</button>
              {(Object.keys(FLOOR_LABELS) as FloorKey[]).map((k) => (
                <button key={k} type="button" className={"redesign-chip" + (design.floor === k ? " is-active" : "")} onClick={() => set({ floor: k })}>{FLOOR_LABELS[k]}</button>
              ))}
            </div>
          </div>

          <div className="redesign-group">
            <div className="redesign-group-label">Mobília</div>
            <div className="redesign-field-row">
              <label className="redesign-field">
                <span>Sofá</span>
                <select className="select" value={design.sofa} onChange={(e) => set({ sofa: e.target.value as SofaVariant })}>
                  {(Object.keys(SOFA_LABELS) as SofaVariant[]).map((k) => <option key={k} value={k}>{SOFA_LABELS[k]}</option>)}
                </select>
              </label>
              <label className="redesign-field">
                <span>Mesa de jantar</span>
                <select className="select" value={design.table} onChange={(e) => set({ table: e.target.value as TableVariant })}>
                  {(Object.keys(TABLE_LABELS) as TableVariant[]).map((k) => <option key={k} value={k}>{TABLE_LABELS[k]}</option>)}
                </select>
              </label>
              <label className="redesign-field">
                <span>Cama</span>
                <select className="select" value={design.bed} onChange={(e) => set({ bed: e.target.value as BedVariant })}>
                  {(Object.keys(BED_LABELS) as BedVariant[]).map((k) => <option key={k} value={k}>{BED_LABELS[k]}</option>)}
                </select>
              </label>
            </div>
          </div>

          <div className="redesign-group">
            <div className="redesign-group-label-row">
              <div className="redesign-group-label">Quadros / arte</div>
              <label className="toggle" style={{ padding: 0 }}>
                <span className={"toggle-track" + (design.artOn ? " is-on" : "")} onClick={() => set({ artOn: !design.artOn })} style={{ cursor: "pointer" }}>
                  <span className="toggle-thumb" style={design.artOn ? { transform: "translateX(14px)" } : undefined} />
                </span>
              </label>
            </div>
            <div className="redesign-art-row">
              {(Object.keys(ART_LABELS) as ArtSetKey[]).map((k) => (
                <button key={k} type="button" className={"redesign-art-item" + (design.art === k && !props.hasCustomArt ? " is-active" : "")}
                  onClick={() => { set({ art: k, artOn: true }); props.onCustomArt?.(null); }} title={ART_LABELS[k]}>
                  <MiniPreview artKey={k} />
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-quiet" style={{ marginTop: 8 }} onClick={() => fileRef.current?.click()}>
              {props.hasCustomArt ? "Trocar a minha imagem" : "Carregar a minha imagem"}
            </button>
            <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
            {uploadErr ? <div className="hint" style={{ color: "#B23B3B" }}>{uploadErr}</div> : null}
            <div className="hint">A imagem fica só neste ecrã (processada localmente no seu computador) — nunca é enviada para nenhum servidor nem fica guardada na ligação partilhada.</div>
          </div>

          <div className="redesign-group">
            <div className="redesign-group-label">Iluminação</div>
            <div className="redesign-chip-row">
              {(Object.keys(TIME_LABELS) as TimeKey[]).map((k) => (
                <button key={k} type="button" className={"redesign-chip" + (design.time === k ? " is-active" : "")} onClick={() => set({ time: k })}>{TIME_LABELS[k]}</button>
              ))}
            </div>
          </div>

          <div className="redesign-actions">
            <button type="button" className="btn btn-primary" onClick={doCopy}>{copied ? "Ligação copiada!" : "Copiar ligação"}</button>
            <button type="button" className="btn btn-quiet" onClick={props.onReset}>Repor</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
