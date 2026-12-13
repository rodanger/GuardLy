import { motion } from 'motion/react'
import { useId, useState, type KeyboardEvent } from 'react'

export type Bar = {
  key: string
  /** Etiqueta del eje X (puede ir vacía para no saturar el eje). */
  axis: string
  /** Nombre completo para tooltip y tabla. */
  label: string
  value: number
  /** Línea de referencia opcional en esta columna (p. ej. el límite diario). */
  marker?: number | null
  /** Texto secundario del tooltip. */
  note?: string
}

/**
 * Columnas de una sola serie: ≤24px, extremo redondeado de 4px y base recta, 2px de aire entre
 * columnas, rejilla tenue. Tooltip al pasar el ratón o con las flechas del teclado, y tabla accesible.
 */
export default function BarChart({ bars, format, axisFormat = format, niceMax = niceCeil, height = 180, markerLabel, title }: {
  bars: Bar[]; format: (v: number) => string; axisFormat?: (v: number) => string; niceMax?: (v: number) => number
  height?: number; markerLabel?: string; title: string
}) {
  const [active, setActive] = useState<number | null>(null)
  const tableId = useId()
  const peak = Math.max(1, ...bars.map((b) => Math.max(b.value, b.marker ?? 0)))
  const top = niceMax(peak)
  const ticks = [top, top / 2, 0]
  const hasMarker = bars.some((b) => b.marker != null)
  const cur = active != null ? bars[active] : null

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    setActive((i) => {
      const n = i ?? (e.key === 'ArrowRight' ? -1 : bars.length)
      return Math.min(bars.length - 1, Math.max(0, n + (e.key === 'ArrowRight' ? 1 : -1)))
    })
  }

  return (
    <div>
      <div className="flex">
        {/* Eje Y */}
        <div className="relative mr-2 w-9 shrink-0 text-right font-mono text-[10px] text-silver-500" style={{ height }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - t / top) * 100}%` }}>{axisFormat(t)}</span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            role="img"
            aria-label={`${title}. Use the arrow keys to read each value; a table follows.`}
            tabIndex={0}
            onKeyDown={onKey}
            onBlur={() => setActive(null)}
            onMouseLeave={() => setActive(null)}
            className="relative rounded-md outline-offset-4"
            style={{ height }}
          >
            {ticks.map((t) => (
              <span key={t} className={`absolute inset-x-0 h-px ${t === 0 ? 'bg-silver-600/60' : 'bg-edge/70'}`} style={{ top: `${(1 - t / top) * 100}%` }} />
            ))}
            <div className="absolute inset-0 flex">
              {bars.map((b, i) => {
                const h = (b.value / top) * 100
                return (
                  <div key={b.key} className="relative flex h-full flex-1 items-end justify-center px-px" onMouseEnter={() => setActive(i)}>
                    {b.marker != null && (
                      <span className="absolute inset-x-0.5 border-t-2 border-dashed border-silver-400/70" style={{ bottom: `${(b.marker / top) * 100}%` }} />
                    )}
                    <motion.span
                      className={`block w-full max-w-6 rounded-t-[4px] transition-colors ${active === i ? 'bg-wine-light' : 'bg-wine-light/75'}`}
                      initial={{ height: 0 }}
                      animate={{ height: `${h}%` }}
                      transition={{ duration: 0.6, ease: 'easeOut', delay: Math.min(i, 30) * 0.015 }}
                      style={{ minHeight: b.value > 0 ? 2 : 0 }}
                    />
                  </div>
                )
              })}
            </div>
            {cur && active != null && (
              <div
                className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-edge bg-raised px-2.5 py-1.5 text-xs shadow-xl shadow-black/40"
                style={{ left: `${((active + 0.5) / bars.length) * 100}%`, bottom: `calc(${Math.min(92, (cur.value / top) * 100)}% + 8px)` }}
              >
                <p className="font-semibold text-silver-50 tabular-nums">{format(cur.value)}</p>
                <p className="text-silver-400">{cur.label}</p>
                {cur.note && <p className="text-silver-500">{cur.note}</p>}
              </div>
            )}
          </div>
          {/* Eje X */}
          <div className="relative mt-1.5 h-3.5 text-[10px] text-silver-500" aria-hidden>
            {bars.map((b, i) => b.axis && (
              <span key={b.key} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${((i + 0.5) / bars.length) * 100}%` }}>{b.axis}</span>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-silver-500">
        {hasMarker && markerLabel && (
          <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-silver-400/70" aria-hidden />{markerLabel}</span>
        )}
        <details className="ml-auto">
          <summary className="cursor-pointer select-none hover:text-silver-300">Show as table</summary>
          <table id={tableId} className="mt-2 w-full text-left text-xs">
            <thead><tr className="text-silver-500"><th className="py-1 pr-4 font-medium">{title}</th><th className="py-1 pr-4 font-medium">Value</th>{hasMarker && <th className="py-1 font-medium">{markerLabel}</th>}</tr></thead>
            <tbody className="divide-y divide-edge text-silver-300">
              {bars.map((b) => (
                <tr key={b.key}><td className="py-1 pr-4">{b.label}</td><td className="py-1 pr-4 font-mono">{format(b.value)}</td>{hasMarker && <td className="py-1 font-mono">{b.marker != null ? format(b.marker) : '—'}</td>}</tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
    </div>
  )
}

/** Redondea hacia arriba a 1, 2 o 5 × 10ⁿ para que la rejilla tenga valores limpios. */
function niceCeil(v: number): number {
  const p = 10 ** Math.floor(Math.log10(v))
  for (const m of [1, 2, 5, 10]) if (v <= m * p) return m * p
  return 10 * p
}
