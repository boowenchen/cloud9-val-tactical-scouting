import atlas from './atlas.json'

export type Team = { id: string; name: string; cloud9: boolean; games: number }
export type Arena = {
  name: string
  games: number
  columns: number
  rows: number
  bounds: { xmin: number; xmax: number; ymin: number; ymax: number }
}
export type Index = {
  is_synthetic_demo?: boolean
  teams: Team[]
  maps: Arena[]
  bin_cm: number
  counts: Record<string, number>
}
export type Period = { rounds: number; positions: number[]; sightlines: number[] }
export type Profile = {
  team_id: string
  map: string
  rounds: number
  operator_rounds: number
  opening?: number
  carried?: number
  buys: number
  new_units?: number
  attacker_rounds: number
  defender_rounds: number
  attacker_buys: number
  defender_buys: number
  after_eco?: number
  after_eco_buys?: number
  after_non_eco?: number
  after_non_eco_buys?: number
  windows: Period[]
}
export type Grid = [
  team: string,
  map: string,
  agent: string,
  ability: string,
  used: number,
  total: number,
  cells: number[],
  aim: string,
]
type Split = [used: number, total: number, casts: number[], mixed: number[]]
export type Anomaly = [
  team: string,
  map: string,
  delta: number,
  agent: string,
  ability: string,
  cell: number,
  hits: number,
  total: number,
  others: number,
  pool: number,
]
export type Source = { grid: Grid; split?: Split }
export type Side = 'Both' | 'Attack' | 'Defense'
export type Cell = {
  id: number
  count: number
  dx: number
  dy: number
  dz: number
  rounds?: number
  kills?: number
}
export type Sample = { agent: string; ability: string; used: number; total: number; cells: Cell[] }

type Utility = { columns: string[]; cell_stride: string[]; grids: Grid[]; anomalies: Anomaly[] }
type Operators = {
  profiles: Profile[]
  windows_s: string[]
  eco_below_credits: number
  position_stride: string[]
  sightline_stride: string[]
}
type Sides = { grids: Split[]; mixed_stride: string[] }

type Read = (name: string) => Promise<unknown | null>

async function readExport(read: Read, rawIndex: unknown) {
  function check<T>(payload: unknown, name: string): T {
    if (payload === null) throw Error('Missing ' + name + '.json')
    if ((payload as { schema?: number })?.schema !== 1) throw Error('Unsupported schema for ' + name)
    return payload as T
  }
  const index = check<Index>(rawIndex, 'index')
  const [profiles, heatmaps, breakdown] = await Promise.all([
    read('operator_profiles'),
    read('utility_heatmaps'),
    read('utility_sides'),
  ])
  const op = check<Operators>(profiles, 'operator_profiles')
  const utility = check<Utility>(heatmaps, 'utility_heatmaps')
  const sides = breakdown === null ? null : check<Sides>(breakdown, 'utility_sides')
  if (
    !index.teams?.some((t) => t.cloud9) ||
    index.teams.length < 2 ||
    !index.maps?.length ||
    !index.maps.every((m) => Object.hasOwn(atlas, m.name) && m.bounds) ||
    !['series_processed', 'valid_series', 'valid_games', 'rounds', 'casts_gridded', 'supplements'].every(
      (key) => Number.isSafeInteger(index.counts?.[key]),
    ) ||
    !op.profiles?.length ||
    !op.profiles.every((p) => p.windows?.length === 3) ||
    !Array.isArray(utility.grids) ||
    !Array.isArray(utility.anomalies) ||
    utility.columns.join() !== 'team_id,map,agent,ability,used_rounds,agent_rounds,cells,aim' ||
    utility.cell_stride.join() !== 'cell,casts,rounds' ||
    op.windows_s.join() !== '0-20,20-40,40+' ||
    op.position_stride.join() !== 'cell,rounds' ||
    op.sightline_stride.join() !== 'cell,operator_kills,rounds,mean_dx_cm,mean_dy_cm' ||
    (sides &&
      (sides.grids.length !== utility.grids.length ||
        sides.mixed_stride.join() !== 'attack_rounds,ax,ay,az,dx,dy,dz'))
  ) {
    throw Error('Incompatible scouting data. Select a matching set of exports.')
  }
  const sources = utility.grids.map((grid, i) => ({ grid, split: sides?.grids[i] }))
  for (const { grid, split } of sources) {
    const flat = grid[6]
    if (
      !Array.isArray(flat) ||
      flat.length % 3 ||
      atob(grid[7]).length !== flat.length ||
      (sides && (!split || split[2].length * 3 !== flat.length || split[3].length % 7))
    )
      throw Error('Inconsistent utility grids. Select a matching set of exports.')
  }
  return { index, op, sources, anomalies: utility.anomalies, hasSides: !!sides }
}

export async function loadData(request = fetch) {
  const from =
    (dir: string): Read =>
    async (name) => {
      const response = await request('./' + dir + '/' + name + '.json', { cache: 'no-store' })
      if (
        response.status === 404 ||
        (response.ok && response.headers.get('content-type')?.includes('text/html'))
      )
        return null
      if (!response.ok) throw Error('Unable to load ' + name + '.json')
      return response.json()
    }
  const derived = from('derived')
  const index = await derived('index')
  if (index !== null) return readExport(derived, index)
  const demo = from('demo')
  const data = await readExport(demo, await demo('index'))
  if (!data.index.is_synthetic_demo) throw Error('Demo is missing its synthetic marker.')
  return data
}

// Never pass a selected file, path, or its contents to fetch. Resolve one complete
// directory up front so a smoke export or a different run cannot fill missing files.
export async function loadFolder(files: File[]) {
  const entries = new Map(
    files.map((file) => [file.webkitRelativePath?.replace(/^[^/]+\//, '') || file.name, file]),
  )
  const dir = entries.has('index.json') ? '' : 'web-data/'
  const read: Read = async (name) => {
    const file = entries.get(dir + name + '.json')
    if (!file) return null
    try {
      return JSON.parse(await file.text())
    } catch {
      throw Error('Cannot read ' + name + '.json')
    }
  }
  return readExport(read, await read('index'))
}

export type Data = Awaited<ReturnType<typeof readExport>>

export function decode({ grid, split }: Source, side: Side): Sample {
  const [, , agent, ability, used, total, flat, aim] = grid
  const bytes = atob(aim)
  if (bytes.length !== flat.length || (split && split[2].length * 3 !== flat.length))
    throw Error('Grid length mismatch')
  const cells: Cell[] = []
  if (side !== 'Both' && !split) throw Error('Missing side breakdown')
  const attack = side === 'Attack'
  let cursor = 0
  for (let i = 0; i < flat.length; i += 3) {
    const id = flat[i]
    let count = flat[i + 1],
      rounds = flat[i + 2]
    let x = bytes.charCodeAt(i),
      y = bytes.charCodeAt(i + 1),
      z = bytes.charCodeAt(i + 2)
    if (side !== 'Both' && split) {
      const n = split[2][i / 3],
        mixed = split[3]
      if (n > 0 && n < count) {
        rounds = attack ? mixed[cursor] : rounds - mixed[cursor]
        const j = cursor + (attack ? 1 : 4)
        x = mixed[j]
        y = mixed[j + 1]
        z = mixed[j + 2]
        cursor += 7
      }
      count = attack ? n : count - n
    }
    if (count)
      cells.push({ id, count, rounds, dx: (x - 128) / 127, dy: (y - 128) / 127, dz: (z - 128) / 127 })
  }
  const portion = (n: number, a = 0) => (side === 'Both' ? n : attack ? a : n - a)
  return { agent, ability, used: portion(used, split?.[0]), total: portion(total, split?.[1]), cells }
}

export function combine(samples: Sample[]) {
  const combined = new Map<number, Cell>()
  for (const sample of samples)
    for (const c of sample.cells) {
      const v = combined.get(c.id) ?? { id: c.id, count: 0, dx: 0, dy: 0, dz: 0 }
      v.count += c.count
      v.dx += c.dx * c.count
      v.dy += c.dy * c.count
      v.dz += c.dz * c.count
      if (samples.length === 1) v.rounds = c.rounds
      combined.set(c.id, v)
    }
  return Array.from(combined.values(), (c) => ({
    ...c,
    dx: c.dx / c.count,
    dy: c.dy / c.count,
    dz: c.dz / c.count,
  }))
}

export function positions(period: Period) {
  const cells: Cell[] = []
  const { positions: p, sightlines: s } = period
  for (let i = 0; i < p.length; i += 2) cells.push({ id: p[i], count: p[i + 1], dx: 0, dy: 0, dz: 0 })
  for (let i = 0; i < s.length; i += 5) {
    const c = cells.find((v) => v.id === s[i])!
    Object.assign(c, { kills: s[i + 1], rounds: s[i + 2], dx: s[i + 3], dy: s[i + 4] })
  }
  return cells
}

// Upper tail of Fisher's exact test, conditional on the two margins.
const logFactorials = [0]
function choose(n: number, k: number) {
  for (let i = logFactorials.length; i <= n; i++) logFactorials.push(logFactorials[i - 1] + Math.log(i))
  return logFactorials[n] - logFactorials[k] - logFactorials[n - k]
}
export function fisher(a: number, n: number, b: number, m: number) {
  let p = 0
  for (let x = a; x <= Math.min(n, a + b); x++)
    p += Math.exp(choose(a + b, x) + choose(n + m - a - b, n - x) - choose(n + m, n))
  return Math.min(1, p)
}

export function deviations(data: Data, team: string, map: Arena) {
  // Include even unreported cells and abilities in the family, before the ETL's top-three cutoff.
  const keys = new Set(
    data.sources.filter((s) => s.grid[1] === map.name).map((s) => s.grid[2] + '/' + s.grid[3]),
  )
  const tests = map.columns * map.rows * keys.size
  return data.anomalies
    .filter((a) => a[0] === team && a[1] === map.name)
    .map((a) => {
      const [, , delta, agent, ability, id, hits, total, others, pool] = a
      const p = Math.min(1, fisher(hits, total, others, pool) * tests)
      return { delta, agent, ability, id, hits, total, others, pool, p }
    })
}
export type Deviation = ReturnType<typeof deviations>[number]
export const format = (n: number) => n.toLocaleString('en-US')
export const title = (name: string) =>
  name === 'kay/o' ? 'KAY/O' : name.replaceAll('-', ' ').replace(/(^| )\w/g, (c) => c.toUpperCase())
