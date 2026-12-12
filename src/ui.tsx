import { useId } from "react";
import type { CSSProperties, ReactNode } from "react";

export type Theme = {
  kind: "light" | "dark";
  bg: { subtle: string; elevated: string };
  text: { primary: string; secondary: string; tertiary: string };
  border: { default: string };
  font: { family: string; caption: { fontSize: string; lineHeight: string } };
};

const THEME: Theme = {
  kind: "light",
  bg: { subtle: "#F1ECE2", elevated: "#FFFFFF" },
  text: { primary: "#2A2621", secondary: "#6E6557", tertiary: "#9C9385" },
  border: { default: "#E3DCCD" },
  font: {
    family:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    caption: { fontSize: "12px", lineHeight: "18px" }
  }
};

export function useTheme(): Theme {
  return THEME;
}

export function Page(props: { title: string; summary?: string; width?: "wide" | "normal"; children?: ReactNode }) {
  return (
    <div className="page">
      <header className="page-header">
        <h1 className="page-title">{props.title}</h1>
        {props.summary ? <p className="page-summary">{props.summary}</p> : null}
      </header>
      <main className="page-body">{props.children}</main>
    </div>
  );
}

export function Section(props: { heading?: string; children?: ReactNode }) {
  return (
    <section className="section">
      {props.heading ? <h2 className="section-heading">{props.heading}</h2> : null}
      <div className="section-body">{props.children}</div>
    </section>
  );
}

export function Text(props: { children?: ReactNode }) {
  return <p className="text">{props.children}</p>;
}

export function Segmented<T extends string>(props: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="tablist">
      {props.options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={props.value === opt.value}
          className={"segmented-item" + (props.value === opt.value ? " is-active" : "")}
          onClick={() => props.onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function Select(props: {
  label?: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <label className="field" htmlFor={id}>
      {props.label ? <span className="field-label">{props.label}</span> : null}
      <select id={id} className="select" value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Toggle(props: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      className={"toggle" + (props.value ? " is-on" : "")}
      aria-pressed={props.value}
      onClick={() => props.onChange(!props.value)}
    >
      <span className="toggle-track">
        <span className="toggle-thumb" />
      </span>
      <span className="toggle-label">{props.label}</span>
    </button>
  );
}

export function Button(props: { label: string; variant?: "primary" | "quiet"; onClick?: () => void }) {
  return (
    <button type="button" className={"btn btn-" + (props.variant ?? "quiet")} onClick={props.onClick}>
      {props.label}
    </button>
  );
}

export function Table(props: { columns: string[]; align?: ("start" | "end")[]; rows: string[][] }) {
  const alignOf = (i: number) => (props.align?.[i] === "end" ? "right" : "left");
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            {props.columns.map((c, i) => (
              <th key={i} style={{ textAlign: alignOf(i) }}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td key={ci} style={{ textAlign: alignOf(ci) }}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Grid(props: { columns?: number; children?: ReactNode }) {
  const style: CSSProperties & Record<string, string> = { "--cols": String(props.columns ?? 2) };
  return (
    <div className="grid" style={style}>
      {props.children}
    </div>
  );
}

export function Metrics(props: { metrics: { value: string; label: string; detail?: string }[] }) {
  return (
    <div className="metrics">
      {props.metrics.map((m, i) => (
        <div className="metric" key={i}>
          <div className="metric-value">{m.value}</div>
          <div className="metric-label">{m.label}</div>
          {m.detail ? <div className="metric-detail">{m.detail}</div> : null}
        </div>
      ))}
    </div>
  );
}

const CHART_COLORS = ["#C1703D", "#2E6F6B"];

export function ColumnSeries(props: {
  labels: string[];
  series: { name: string; values: number[] }[];
  unit?: string;
  format?: (v: number) => string;
}) {
  const max = Math.max(1, ...props.series.flatMap((s) => s.values));
  const fmt = props.format ?? ((v: number) => String(v));
  return (
    <div className="chart">
      <div className="chart-legend">
        {props.series.map((s, i) => (
          <span className="chart-legend-item" key={i}>
            <span className="chart-legend-swatch" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
            {s.name}
          </span>
        ))}
      </div>
      {props.labels.map((label, li) => (
        <div className="chart-row" key={li}>
          <div className="chart-row-label">{label}</div>
          <div className="chart-bars">
            {props.series.map((s, si) => {
              const v = s.values[li] ?? 0;
              const pct = max > 0 ? (v / max) * 100 : 0;
              return (
                <div className="chart-bar-row" key={si}>
                  <div className="chart-bar-track">
                    <div
                      className="chart-bar"
                      style={{ width: pct + "%", background: CHART_COLORS[si % CHART_COLORS.length] }}
                    />
                  </div>
                  <span className="chart-bar-value">{v > 0 ? fmt(v) : "—"}</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function Callout(props: { lead: string; children?: ReactNode }) {
  return (
    <div className="callout">
      <div className="callout-lead">{props.lead}</div>
      <div className="callout-body">{props.children}</div>
    </div>
  );
}

export function Properties(props: { items: { label: string; value: string }[] }) {
  return (
    <dl className="properties">
      {props.items.map((it, i) => (
        <div className="properties-row" key={i}>
          <dt>{it.label}</dt>
          <dd>{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}
