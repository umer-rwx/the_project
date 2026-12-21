import { useState } from 'react'
import type { SweepResult } from '@/engine/calibration'

/** Horizontal bars for one 0-1 metric; a single series, so one colour and no legend. */
export function MetricBars({ title, rows }: { title: string; rows: { label: string; value: number }[] }) {
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 text-xs font-medium">{title}</figcaption>
      <div className="space-y-2">
        {rows.map((row) => (
          <div
            key={row.label}
            title={`${row.label}: ${row.value.toFixed(3)}`}
            className="grid grid-cols-[minmax(0,7.5rem)_minmax(1rem,1fr)_2rem] items-center gap-2 rounded text-xs hover:bg-muted/60"
          >
            <span className="truncate text-muted-foreground">{row.label}</span>
            <span className="border-l py-0.5">
              <span className="block h-2 rounded-r bg-primary" style={{ width: `${row.value * 100}%` }} />
            </span>
            <span className="text-right tabular-nums">{row.value.toFixed(2)}</span>
          </div>
        ))}
      </div>
    </figure>
  )
}

const W = 260
const H = 130
const PAD = { left: 30, right: 18, top: 10, bottom: 20 }

/** Metric against threshold, with the target and the value the sweep picked. */
export function SweepChart({ title, sweep, target, current }: {
  title: string
  sweep: SweepResult
  target?: number
  current: number
}) {
  const [hover, setHover] = useState<number | null>(null)
  const { points, chosen } = sweep
  const first = points[0].threshold
  const last = points[points.length - 1].threshold
  const x = (t: number) => PAD.left + ((t - first) / (last - first)) * (W - PAD.left - PAD.right)
  const y = (v: number) => H - PAD.bottom - Math.max(0, v) * (H - PAD.top - PAD.bottom)
  const step = (W - PAD.left - PAD.right) / (points.length - 1)
  const picked = points.find((point) => point.threshold === chosen) ?? points[0]
  const missed = target !== undefined && picked.value < target
  const shown = hover === null ? picked : points[hover]

  return (
    <figure className="min-w-0">
      <figcaption className="text-xs font-medium">{title}</figcaption>
      <p className="mb-1 text-xs tabular-nums text-muted-foreground">
        {hover === null && missed
          ? `No value meets the target (config ${current})`
          : `${hover === null ? 'Sweep picks' : 'At'} ${shown.threshold.toFixed(3)}: ${shown.value.toFixed(2)}${hover === null ? ` (config ${current})` : ''}`}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${title}; values are in the table below`}>
        {[0, 0.5, 1].map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-border" />
            <text x={PAD.left - 5} y={y(tick) + 3} textAnchor="end" className="fill-muted-foreground text-[.6875rem]">{tick}</text>
          </g>
        ))}
        {[first, last].map((tick) => (
          <text
            key={tick} x={x(tick)} y={H - 6} className="fill-muted-foreground text-[.6875rem]"
            textAnchor={tick === first ? 'start' : 'end'}
          >
            {tick.toFixed(2)}
          </text>
        ))}
        {target !== undefined ? (
          <>
            <line
              x1={PAD.left} x2={W - PAD.right} y1={y(target)} y2={y(target)}
              strokeWidth={1.5} strokeDasharray="6 4" className="stroke-muted-foreground"
            />
            <text x={W - PAD.right} y={y(target) - 4} textAnchor="end" className="fill-muted-foreground text-[.6875rem]">
              target {target.toFixed(2)}
            </text>
          </>
        ) : null}
        <polyline
          points={points.map((point) => `${x(point.threshold)},${y(point.value)}`).join(' ')}
          fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-primary"
        />
        {hover !== null || !missed ? (
          <circle cx={x(shown.threshold)} cy={y(shown.value)} r={4} strokeWidth={2} className="fill-primary stroke-card" />
        ) : null}
        {points.map((point, i) => (
          <rect
            key={point.threshold} x={x(point.threshold) - step / 2} y={0} width={step} height={H}
            fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
          />
        ))}
      </svg>
    </figure>
  )
}
