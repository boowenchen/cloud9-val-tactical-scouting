import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { combine, decode, deviations, fisher, loadData, positions, type Source } from './data'
import { geometry } from './geometry'

test('known one-sided Fisher exact probability', () => {
  expect(fisher(8, 10, 1, 10)).toBeCloseTo(0.002738747, 8)
})
test('a mixed cell keeps distinct rounds and cast-weighted aim', () => {
  const source: Source = {
    grid: ['t', 'm', 'a', 'b', 3, 8, [3, 4, 3], btoa(String.fromCharCode(192, 192, 128))],
    split: [1, 4, [2], [1, 255, 128, 128, 128, 255, 128]],
  }
  const a = decode(source, 'Attack'),
    d = decode(source, 'Defense')
  expect(a.cells[0]).toMatchObject({ rounds: 1, count: 2, dx: 1, dy: 0 })
  expect(d.cells[0]).toMatchObject({ rounds: 2, count: 2, dx: 0, dy: 1 })
  expect(combine([a, d])[0]).toEqual({ id: 3, count: 4, dx: 0.5, dy: 0.5, dz: 0 })
})
test('loader rejects schema drift', async () => {
  await expect(loadData(async () => Response.json({ schema: 2 }))).rejects.toThrow('Unsupported schema')
})
const path = '../derived/web-data/'
test.skipIf(!existsSync(path + 'index.json'))(
  'full local export reconciles across loaders, maps, sides and windows',
  async () => {
    const data = await loadData(async (url) => {
      const file = path + String(url).split('/').pop()
      return existsSync(file) ? new Response(readFileSync(file)) : new Response(null, { status: 404 })
    })
    const { counts, maps, teams, bin_cm } = data.index
    expect(maps.reduce((sum, m) => sum + m.games, 0)).toBe(counts.valid_games)
    expect(teams.reduce((sum, t) => sum + t.games, 0)).toBe(2 * counts.valid_games)
    let casts = 0,
      rounds = 0,
      operators = 0,
      attack = 0
    for (const source of data.sources) {
      const sample = decode(source, 'Both')
      casts += sample.cells.reduce((n, c) => n + c.count, 0)
      if (!source.split) continue
      const a = decode(source, 'Attack'),
        d = decode(source, 'Defense')
      if (a.used > a.total || d.used > d.total || a.used + d.used !== sample.used)
        throw Error('Bad denominator')
      const left = new Map(a.cells.map((c) => [c.id, c])),
        right = new Map(d.cells.map((c) => [c.id, c]))
      for (const c of sample.cells) {
        const x = left.get(c.id),
          y = right.get(c.id)
        attack += x?.count ?? 0
        if (
          (x?.count ?? 0) + (y?.count ?? 0) !== c.count ||
          (x?.rounds ?? 0) + (y?.rounds ?? 0) !== c.rounds
        )
          throw Error('Bad split')
        for (const axis of ['dx', 'dy', 'dz'] as const) {
          const mean = ((x ? x[axis] * x.count : 0) + (y ? y[axis] * y.count : 0)) / c.count
          if (!Number.isFinite(mean) || Math.abs(c[axis] - mean) > 1 / 127 + 1e-8) throw Error('Bad aim')
        }
      }
    }
    for (const profile of data.op.profiles) {
      rounds += profile.rounds
      operators += profile.operator_rounds
      for (const w of profile.windows) {
        const cells = positions(w)
        expect(cells.length * 2).toBe(w.positions.length)
        expect(cells.filter((c) => c.kills).length * 5).toBe(w.sightlines.length)
      }
    }
    for (const [, , delta, , , , hits, total, others, pool] of data.anomalies) {
      expect(delta).toBeCloseTo(100 * (hits / total - others / pool), 2)
    }
    for (const map of maps) {
      const g = geometry(map, bin_cm)
      expect(g.zones.length).toBeGreaterThanOrEqual(2)
      for (const t of teams.filter((t) => t.cloud9))
        for (const a of deviations(data, t.id, map)) {
          expect(a.delta).toBeCloseTo(100 * (a.hits / a.total - a.others / a.pool), 2)
          expect(g.location(a.id)).toBeTruthy()
        }
    }
    expect(casts).toBe(counts.casts_gridded)
    expect(rounds).toBe(2 * counts.rounds)
    expect(operators).toBe(counts.operator_team_rounds)
    if (data.hasSides) {
      expect(attack).toBeGreaterThan(0)
      expect(attack).toBeLessThan(casts)
    }
  },
  20000,
)
