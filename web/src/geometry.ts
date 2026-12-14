import atlas from './atlas.json'
import type { Arena } from './data'

type Atlas = {
  xMultiplier: number
  yMultiplier: number
  xScalarToAdd: number
  yScalarToAdd: number
  callouts: [string, number, number][]
}

// Work in a 1000-unit square. Rotate both the radar and the projected world
// so the attacking spawn is at the bottom, independent of the map's axes.
export function geometry(map: Arena, bin: number) {
  const a = (atlas as unknown as Record<string, Atlas>)[map.name]
  const angle = ['ascent', 'haven', 'split', 'abyss', 'corrode'].includes(map.name)
    ? 90
    : map.name === 'icebox'
      ? -90
      : 0
  function rotate(x: number, y: number) {
    if (angle === 90) return { x: -y, y: x }
    if (angle === -90) return { x: y, y: -x }
    return { x, y }
  }
  function vector(dx: number, dy: number) {
    return rotate(1000 * dy * a.xMultiplier, 1000 * dx * a.yMultiplier)
  }
  function project(x: number, y: number) {
    const point = rotate(
      1000 * (y * a.xMultiplier + a.xScalarToAdd - 0.5),
      1000 * (x * a.yMultiplier + a.yScalarToAdd - 0.5),
    )
    return { x: point.x + 500, y: point.y + 500 }
  }
  const { xmin, xmax, ymin, ymax } = map.bounds
  const center = (i: number, min: number, max: number) =>
    (min + i * bin + Math.min(max, min + (i + 1) * bin)) / 2
  function point(id: number) {
    return project(
      center(id % map.columns, xmin, xmax),
      center(Math.floor(id / map.columns), ymin, ymax),
    )
  }
  const labels = a.callouts.map(([name, x, y]) => ({ name, ...project(x, y) }))
  const zones = labels.filter((l) => /^[ABC] Site$/.test(l.name))
  const mid = labels.filter((l) => l.name.startsWith('Mid '))
  if (mid.length) {
    const avg = (k: 'x' | 'y') => mid.reduce((sum, l) => sum + l[k], 0) / mid.length
    zones.push({ name: 'Mid', x: avg('x'), y: avg('y') })
  }
  function location(id: number) {
    const p = point(id)
    const distance = (l: typeof p) => Math.hypot(l.x - p.x, l.y - p.y)
    return labels
      .reduce((best, l) => (distance(l) < distance(best) ? l : best))
      .name.replace(' Side Spawn', ' Spawn')
  }
  return { angle, point, vector, location, zones, step: 1000 * bin * a.xMultiplier }
}
export type Geometry = ReturnType<typeof geometry>
