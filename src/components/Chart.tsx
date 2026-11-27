import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { fmtDay, fmtShort, niceTicks } from '../lib/format';

export interface ChartPoint {
  /** Zeitpunkt in ms. */
  at: number;
  value: number;
  /** Zusatzzeile im Tooltip, z. B. "7 × 82,5 kg". */
  caption?: string;
  /** Laufendes Training: wird hohl gezeichnet und nur gestrichelt angebunden. */
  live?: boolean;
}

interface Props {
  points: ChartPoint[];
  /** Formatiert einen Wert für Achse und Tooltip. */
  format: (v: number) => string;
  /** Kurze Beschreibung für Screenreader, z. B. "Geschätztes 1RM". */
  label: string;
}

const W = 340;
const H = 210;
const M = { left: 46, right: 14, top: 14, bottom: 28 };

/**
 * Liniendiagramm für eine einzelne Reihe (eine Achse, kein Doppel-Diagramm).
 * Dünne Linie (2 px), Marker mit 2 px Ring in Flächenfarbe, Fläche mit 10 % Deckkraft,
 * Haarlinien als Raster. Tippen, Ziehen oder Pfeiltasten wählen einen Punkt; Werte stehen
 * zusätzlich in der Tabellenansicht der Seite.
 */
export function LineChart({ points, format, label }: Props) {
  const uid = useId();
  const [sel, setSel] = useState<number | null>(null);

  const geo = useMemo(() => {
    const xs = points.map((p) => p.at);
    const ys = points.map((p) => p.value);
    const ticks = niceTicks(Math.min(...ys), Math.max(...ys), 4);
    const y0 = ticks[0];
    const y1 = ticks[ticks.length - 1];
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const innerW = W - M.left - M.right;
    const innerH = H - M.top - M.bottom;
    const sx = (t: number) => (x1 === x0 ? M.left + innerW / 2 : M.left + ((t - x0) / (x1 - x0)) * innerW);
    const sy = (v: number) => M.top + innerH - ((v - y0) / (y1 - y0 || 1)) * innerH;
    return { ticks, sx, sy, x0, x1, base: M.top + innerH };
  }, [points]);

  if (points.length === 0) return null;

  const active = sel ?? points.length - 1;
  const p = points[active];
  const px = geo.sx(p.at);
  // Das laufende Training (live) gehört nicht zur Linie: sonst wirkt der Zwischenstand wie ein Einbruch.
  const solid = points.filter((pt) => !pt.live);
  const liveIdx = points.findIndex((pt) => pt.live);
  const path = solid.map((pt, i) => `${i === 0 ? 'M' : 'L'}${geo.sx(pt.at).toFixed(1)},${geo.sy(pt.value).toFixed(1)}`).join(' ');
  const area = solid.length > 1
    ? `${path} L${geo.sx(solid[solid.length - 1].at).toFixed(1)},${geo.base} L${geo.sx(solid[0].at).toFixed(1)},${geo.base} Z`
    : '';
  const lastSolid = solid[solid.length - 1];
  const livePt = liveIdx >= 0 ? points[liveIdx] : null;
  const showAllMarkers = points.length <= 24;
  const bestIdx = points.reduce((b, pt, i) => (pt.value > points[b].value ? i : b), 0);

  const nearest = (clientX: number, rect: DOMRect): number => {
    const x = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    let dist = Infinity;
    points.forEach((pt, i) => {
      const d = Math.abs(geo.sx(pt.at) - x);
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    return best;
  };

  const onPointer = (e: PointerEvent<SVGRectElement>) => {
    setSel(nearest(e.clientX, e.currentTarget.getBoundingClientRect()));
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') setSel(Math.max(0, active - 1));
    else if (e.key === 'ArrowRight') setSel(Math.min(points.length - 1, active + 1));
    else if (e.key === 'Home') setSel(0);
    else if (e.key === 'End') setSel(points.length - 1);
    else return;
    e.preventDefault();
  };

  // Vier Beschriftungen an der Zeitachse: erster, letzter und dazwischen.
  const xLabels = points.length === 1 ? [geo.x0] : [geo.x0, geo.x0 + (geo.x1 - geo.x0) / 2, geo.x1];

  return (
    <div
      className="chart"
      role="group"
      tabIndex={0}
      aria-label={`${label}, Diagramm. Pfeiltasten wählen einen Punkt.`}
      onKeyDown={onKey}
    >
      <div className="chart-tip" role="status">
        <span className="chart-tip-value">{format(p.value)}</span>
        <span className="chart-tip-date">{fmtDay(p.at)}{p.live ? ' · läuft' : ''}</span>
        {p.caption && <span className="chart-tip-cap">{p.caption}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label={label}>
        <g className="chart-grid">
          {geo.ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={W - M.right} y1={geo.sy(t)} y2={geo.sy(t)} />
              <text x={M.left - 8} y={geo.sy(t)} textAnchor="end" dominantBaseline="middle">
                {format(t).replace(' kg', '')}
              </text>
            </g>
          ))}
        </g>
        <g className="chart-axis">
          {xLabels.map((t, i) => (
            <text
              key={t}
              x={geo.sx(t)}
              y={H - 8}
              textAnchor={xLabels.length === 1 ? 'middle' : i === 0 ? 'start' : i === xLabels.length - 1 ? 'end' : 'middle'}
            >
              {fmtShort(t)}
            </text>
          ))}
        </g>

        {solid.length > 1 && <path d={area} className="chart-area" />}
        {solid.length > 1 && <path d={path} className="chart-line" />}
        {livePt && lastSolid && (
          <line
            x1={geo.sx(lastSolid.at)}
            y1={geo.sy(lastSolid.value)}
            x2={geo.sx(livePt.at)}
            y2={geo.sy(livePt.value)}
            className="chart-live-link"
          />
        )}

        <line x1={px} x2={px} y1={M.top} y2={geo.base} className="chart-cross" />

        {points.map((pt, i) => {
          const isKey = i === active || i === points.length - 1 || i === bestIdx;
          if (!showAllMarkers && !isKey) return null;
          return (
            <circle
              key={`${uid}-${pt.at}`}
              cx={geo.sx(pt.at)}
              cy={geo.sy(pt.value)}
              r={i === active ? 6 : 4}
              className={`${i === active ? 'chart-dot on' : 'chart-dot'}${pt.live ? ' live' : ''}`}
            />
          );
        })}

        {/* Große, unsichtbare Trefferfläche: der Zeiger muss nur in der Nähe sein */}
        <rect
          x={M.left - 6}
          y={M.top}
          width={W - M.left - M.right + 12}
          height={H - M.top - M.bottom}
          fill="transparent"
          onPointerDown={onPointer}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' || e.buttons > 0) onPointer(e);
          }}
        />
      </svg>
    </div>
  );
}

export interface RepsPoint {
  at: number;
  total: number;
  max: number;
  avg: number;
  live?: boolean;
  /** Zusatzzeile im Tooltip, z. B. das Gewicht. */
  caption?: string;
}

export type RepsShow = { total: boolean; max: boolean; avg: boolean };

const RW = 340;
const RH = 190;

/**
 * Wiederholungen je Training: Balken = gesamt, Punkt = höchster Satz, Strich = Durchschnitt je Satz.
 * Die Formen unterscheiden sich, nicht nur die Farben. Das laufende Training ist hohl/gestrichelt.
 */
export function RepsChart({ points, show, label }: { points: RepsPoint[]; show: RepsShow; label: string }) {
  const [sel, setSel] = useState<number | null>(null);
  if (points.length === 0) return null;

  const vals = points.flatMap((p) => [show.total ? p.total : 0, show.max ? p.max : 0, show.avg ? p.avg : 0]);
  const ticks = niceTicks(0, Math.max(...vals, 1), 4);
  const y1 = ticks[ticks.length - 1];
  const xs = points.map((p) => p.at);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const innerW = RW - M.left - M.right;
  const innerH = RH - M.top - M.bottom;
  const sx = (t: number) => (x1 === x0 ? M.left + innerW / 2 : M.left + ((t - x0) / (x1 - x0)) * innerW);
  const sy = (v: number) => M.top + innerH - (v / (y1 || 1)) * innerH;
  const base = M.top + innerH;
  const barW = Math.max(8, Math.min(22, (innerW / points.length) * 0.55));

  const active = sel ?? points.length - 1;
  const p = points[active];
  const nearest = (clientX: number, rect: DOMRect): number => {
    const x = ((clientX - rect.left) / rect.width) * RW;
    let best = 0;
    let dist = Infinity;
    points.forEach((pt, i) => {
      const d = Math.abs(sx(pt.at) - x);
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    return best;
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') setSel(Math.max(0, active - 1));
    else if (e.key === 'ArrowRight') setSel(Math.min(points.length - 1, active + 1));
    else return;
    e.preventDefault();
  };
  const fmt1 = (n: number) => String(n).replace('.', ',');
  const xLabels = points.length === 1 ? [x0] : [x0, x0 + (x1 - x0) / 2, x1];

  return (
    <div className="chart" role="group" tabIndex={0} aria-label={`${label}, Diagramm. Pfeiltasten wählen ein Training.`} onKeyDown={onKey}>
      <div className="chart-tip" role="status">
        {show.total && <span className="chart-tip-value">Σ {p.total}</span>}
        {show.max && <span className="chart-tip-value sub">Max {p.max}</span>}
        {show.avg && <span className="chart-tip-value sub">Ø {fmt1(p.avg)}</span>}
        <span className="chart-tip-date">{fmtDay(p.at)}{p.live ? ' · läuft' : ''}</span>
        {p.caption && <span className="chart-tip-cap">{p.caption}</span>}
      </div>
      <svg viewBox={`0 0 ${RW} ${RH}`} className="chart-svg" role="img" aria-label={label}>
        <g className="chart-grid">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={RW - M.right} y1={sy(t)} y2={sy(t)} />
              <text x={M.left - 8} y={sy(t)} textAnchor="end" dominantBaseline="middle">{t}</text>
            </g>
          ))}
        </g>
        <g className="chart-axis">
          {xLabels.map((t, i) => (
            <text key={t} x={sx(t)} y={RH - 8} textAnchor={xLabels.length === 1 ? 'middle' : i === 0 ? 'start' : i === xLabels.length - 1 ? 'end' : 'middle'}>
              {fmtShort(t)}
            </text>
          ))}
        </g>
        <line x1={sx(p.at)} x2={sx(p.at)} y1={M.top} y2={base} className="chart-cross" />
        {points.map((pt, i) => {
          const cx = sx(pt.at);
          const cls = pt.live ? ' live' : '';
          return (
            <g key={pt.at} opacity={i === active ? 1 : 0.9}>
              {show.total && (
                <rect x={cx - barW / 2} y={sy(pt.total)} width={barW} height={Math.max(0, base - sy(pt.total))} rx={3} className={`rc-bar${cls}`} />
              )}
              {show.avg && <line x1={cx - barW / 2 - 2} x2={cx + barW / 2 + 2} y1={sy(pt.avg)} y2={sy(pt.avg)} className={`rc-avg${cls}`} />}
              {show.max && <circle cx={cx} cy={sy(pt.max)} r={i === active ? 5 : 4} className={`rc-max${cls}`} />}
            </g>
          );
        })}
        <rect
          x={M.left - 6}
          y={M.top}
          width={innerW + 12}
          height={innerH}
          fill="transparent"
          onPointerDown={(e) => setSel(nearest(e.clientX, e.currentTarget.getBoundingClientRect()))}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' || e.buttons > 0) setSel(nearest(e.clientX, e.currentTarget.getBoundingClientRect()));
          }}
        />
      </svg>
    </div>
  );
}
