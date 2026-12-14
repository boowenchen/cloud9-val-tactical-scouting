import { radar } from './artwork'
import { useEffect, useRef, useState } from 'react'
import { Locate, Minus, Plus } from 'lucide-react'
import type { Cell } from './data'
import type { Geometry } from './geometry'

const colors = [
  [0, 80, 255, 0],
  [0, 112, 255, 144],
  [0, 208, 255, 205],
  [0, 245, 187, 225],
  [255, 226, 48, 246],
  [255, 108, 28, 255],
  [255, 44, 63, 255],
]

// Smooth a single density field before colour mapping. Drawing independent
// translucent discs would let draw order, rather than activity, set the hue.
function heat(canvas: HTMLCanvasElement, cells: Cell[], geo: Geometry) {
  const size = canvas.width,
    scale = size / 1000
  const ctx = canvas.getContext('2d')!
  const field = new Float32Array(size * size)
  const radius = geo.step * scale * 0.51
  for (const c of cells) {
    const p = geo.point(c.id),
      cx = p.x * scale,
      cy = p.y * scale
    const x0 = Math.max(0, Math.floor(cx - 3 * radius)),
      y0 = Math.max(0, Math.floor(cy - 3 * radius))
    for (let y = y0; y < Math.min(size, cy + 3 * radius); y++) {
      for (let x = x0; x < Math.min(size, cx + 3 * radius); x++) {
        field[y * size + x] += c.count * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * radius ** 2))
      }
    }
  }
  const peak = field.reduce((max, n) => Math.max(n, max), 0.001)
  const pixels = ctx.createImageData(size, size)
  field.forEach((v, i) => {
    if (!v) return
    const level = Math.min(5.999, 6.8 * (v / peak) ** 0.66)
    const k = Math.floor(level)
    for (let j = 0; j < 4; j++)
      pixels.data[4 * i + j] = colors[k][j] + (colors[k + 1][j] - colors[k][j]) * (level - k)
  })
  ctx.putImageData(pixels, 0, 0)
}

type Props = {
  name: string
  geo: Geometry
  cells: Cell[]
  op: boolean
  rays: boolean
  focus?: number
  empty: string
}
export function Radar({ name, geo, cells, op, rays, focus, empty }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hover, setHover] = useState<number>()
  const [pinned, pin] = useState<number>()
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  useEffect(() => {
    heat(canvas.current!, cells, geo)
    pin(undefined)
    setHover(undefined)
  }, [cells, geo])
  const current = cells.find((c) => c.id === (hover ?? pinned ?? focus))
  const origin = current && geo.point(current.id)
  const arrows: Cell[] = []
  if (op) arrows.push(...cells.filter((c) => c.kills))
  else {
    if (current) arrows.push(current)
    const ranked = [...cells].sort(
      (a, b) => b.count * Math.hypot(b.dx, b.dy) - a.count * Math.hypot(a.dx, a.dy),
    )
    for (const c of ranked) {
      const p = geo.point(c.id)
      if (
        Math.hypot(c.dx, c.dy) < 0.12 ||
        arrows.some((v) => {
          const q = geo.point(v.id)
          return Math.hypot(p.x - q.x, p.y - q.y) < 107
        })
      )
        continue
      arrows.push(c)
      if (arrows.length >= 11) break
    }
  }
  function reset() {
    setZoom(1)
    setPan({ x: 0, y: 0 })
    pin(undefined)
  }
  return (
    <div className="radar">
      <div
        className="field"
        style={{
          transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})`,
          cursor: zoom > 1 ? 'grab' : 'default',
          touchAction: zoom > 1 ? 'none' : 'pan-y',
        }}
        onPointerDown={(e) => {
          if (zoom > 1) {
            drag.current = { x: e.clientX - pan.x, y: e.clientY - pan.y, moved: false }
          }
        }}
        onPointerMove={(e) => {
          const start = drag.current
          if (!start) return
          const limit = (e.currentTarget.clientHeight * (zoom - 1)) / 2
          const clamp = (v: number) => Math.min(limit, Math.max(-limit, v))
          if (Math.hypot(e.clientX - start.x - pan.x, e.clientY - start.y - pan.y) > 3)
            start.moved = true
          if (start.moved) {
            e.currentTarget.setPointerCapture(e.pointerId)
            setPan({ x: clamp(e.clientX - start.x), y: clamp(e.clientY - start.y) })
          }
        }}
        onPointerUp={() => {
          drag.current = null
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
        onClick={() => pin(undefined)}
        onPointerLeave={() => {
          setHover(undefined)
          drag.current = null
        }}
      >
        <svg viewBox="0 0 1000 1000" aria-label={name + ' tactical map'}>
          <defs>
            <filter id="slate" colorInterpolationFilters="sRGB">
              <feColorMatrix values="1.10 0 0 0 -.30  0 1.1 0 0 -.23  0 0 1.1 0 -.15  0 0 0 1 0" />
            </filter>
          </defs>
          <image
            href={radar(name)}
            width="1000"
            height="1000"
            filter="url(#slate)"
            transform={`rotate(${geo.angle} 500 500)`}
          />
        </svg>
        <canvas width="550" height="550" ref={canvas} />
        <svg viewBox="0 0 1000 1000" opacity=".34" aria-hidden="true">
          <defs>
            <filter id="edges" colorInterpolationFilters="sRGB">
              <feColorMatrix values="0 0 0 0 .82  0 0 0 0 .9  0 0 0 0 1  0 0 5 0 -2.42" />
            </filter>
          </defs>
          <image
            href={radar(name)}
            width="1000"
            height="1000"
            filter="url(#edges)"
            transform={`rotate(${geo.angle} 500 500)`}
          />
        </svg>
        <svg viewBox="0 0 1000 1000">
          <defs>
            <marker
              id="head"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M0 0L10 5L0 10L2 5Z" fill="white" />
            </marker>
          </defs>
          {rays &&
            arrows.map((c) => {
              const p = geo.point(c.id)
              const { x, y } = geo.vector(c.dx, c.dy)
              const length = op ? 1 : Math.min(3800, 195 / Math.hypot(x, y))
              return (
                <g key={c.id} className="ray">
                  <line
                    x1={p.x}
                    y1={p.y}
                    x2={p.x + x * length}
                    y2={p.y + y * length}
                    stroke="white"
                    strokeWidth="3.3"
                    strokeDasharray={op ? undefined : '10 6'}
                    markerEnd="url(#head)"
                  />
                  <circle cx={p.x} cy={p.y} r="7" stroke="white" strokeWidth="3.5" fill="#0b1b2a" />
                </g>
              )
            })}
          {geo.zones.map((z) => (
            <g key={z.name} transform={`translate(${z.x},${z.y})`}>
              <rect
                x={z.name === 'Mid' ? -41 : -24}
                y="-23"
                width={z.name === 'Mid' ? 82 : 48}
                height="46"
                rx="7"
                stroke="#dcecf8"
                strokeWidth="2"
                fill="#09121eef"
              />
              <text
                y="12"
                fill="white"
                fontFamily="Barlow Condensed"
                fontWeight="700"
                fontSize="36"
                textAnchor="middle"
              >
                {z.name.toUpperCase().replace(' SITE', '')}
              </text>
            </g>
          ))}
          {origin && (
            <circle
              cx={origin.x}
              cy={origin.y}
              r={geo.step * 0.65}
              stroke="white"
              fill="none"
              strokeWidth="4"
            />
          )}
          {cells.map((c) => {
            const p = geo.point(c.id),
              half = geo.step / 2
            return (
              <rect
                key={c.id}
                x={p.x - half}
                y={p.y - half}
                width={2 * half}
                height={2 * half}
                fill="transparent"
                cursor="crosshair"
                onPointerEnter={() => setHover(c.id)}
                onPointerLeave={() => setHover(undefined)}
                onClick={(e) => {
                  e.stopPropagation()
                  pin(c.id === pinned ? undefined : c.id)
                }}
              />
            )
          })}
        </svg>
      </div>
      {current && origin && (
        <div className="readout">
          <strong>{geo.location(current.id)}</strong>
          {op ? (
            <>
              {current.count} holder rounds · {current.kills ?? 0} kills
            </>
          ) : (
            <>
              {current.count} casts{current.rounds !== undefined && ' · ' + current.rounds + ' rounds'}
            </>
          )}
          {rays && !op && (
            <span>
              Pitch{' '}
              {Math.round((Math.atan2(current.dz, Math.hypot(current.dx, current.dy)) * 180) / Math.PI)}°
              · XYZ &nbsp;{[current.dx, current.dy, current.dz].map((v) => v.toFixed(2)).join(' / ')}
            </span>
          )}
          {op && current.kills && (
            <span>Mean offset &nbsp;{(Math.hypot(current.dx, current.dy) / 100).toFixed(1)} m</span>
          )}
        </div>
      )}
      {!cells.length && <div className="no-cells">{empty}</div>}
      <div className="map-tools">
        <button aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(zoom + 0.5)}>
          <Plus />
        </button>
        <button
          aria-label="Zoom out"
          disabled={zoom <= 1}
          onClick={() => {
            setZoom(zoom - 0.5)
            setPan({ x: 0, y: 0 })
          }}
        >
          <Minus />
        </button>
        <button aria-label="Reset view" onClick={reset}>
          <Locate />
        </button>
      </div>
      <div className="legend">
        <span>{op ? 'Holder' : 'Cast'} density</span>
        <div className="flex items-center gap-2">
          Low <i /> High
        </div>
      </div>
    </div>
  )
}
