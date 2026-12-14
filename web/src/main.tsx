import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronDown,
  Crosshair,
  Database,
  Download,
  FolderOpen,
  Layers3,
  Maximize,
  Minimize,
  ScanEye,
  Shield,
  Users,
  Waypoints,
} from 'lucide-react'
import '@fontsource/barlow-condensed/latin-700.css'
import {
  combine,
  decode,
  deviations,
  format,
  loadData,
  loadFolder,
  positions,
  title,
  type Arena,
  type Data,
  type Deviation,
  type Profile,
  type Side,
  type Team,
} from './data'
import { portrait, radar } from './artwork'
import sentinels from '../public/sen.png?inline'
import { geometry } from './geometry'
import { Radar } from './Radar'
import { Brief, League } from './Insights'
import './style.css'

function Select({
  label,
  icon,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string
  icon?: ReactNode
  value: string
  options: [string, string][]
  onChange: (s: string) => void
  disabled?: boolean
}) {
  return (
    <label className="select">
      {icon}
      <select
        aria-label={label}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </label>
  )
}
const unique = (list: string[]) =>
  Array.from(new Set(list))
    .sort()
    .map((v): [string, string] => [v, title(v)])
const windows = ['0–20s · Opening', '20–40s · Mid-round', '40s+ · Post-plant / Retake']

type ScoutProps = { data: Data; team: Team; home: Team; map: Arena; profile: Profile; self: boolean }
function Scout({ data, team, home, map, profile, self }: ScoutProps) {
  const [agent, setAgent] = useState('')
  const [ability, setAbility] = useState('')
  const [side, setSide] = useState<Side>('Both')
  const [op, setOp] = useState(false)
  const [period, setPeriod] = useState(0)
  const [rays, setRays] = useState(true)
  const [expanded, expand] = useState(false)
  const [selected, select] = useState<Deviation>()
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') expand(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const geo = useMemo(() => geometry(map, data.index.bin_cm), [map, data])
  const trends = useMemo(() => deviations(data, team.id, map), [data, team, map])
  const sources = useMemo(
    () => data.sources.filter(({ grid: g }) => g[0] === team.id && g[1] === map.name),
    [data, team, map],
  )
  const samples = useMemo(() => sources.map((s) => decode(s, side)), [sources, side])
  const filtered = samples.filter((s) => !agent || agent === s.agent)
  const w = profile.windows[period]
  const cells = useMemo(
    () =>
      op
        ? positions(w)
        : combine(
            samples.filter((s) => (!agent || agent === s.agent) && (!ability || ability === s.ability)),
          ),
    [op, w, samples, agent, ability],
  )
  const abilitySample = filtered.find((s) => s.ability === ability)
  const casts = cells.reduce((n, c) => n + c.count, 0)
  function pick(t: Deviation) {
    const clear = t === selected
    select(clear ? undefined : t)
    setOp(false)
    setAgent(clear ? '' : t.agent)
    setAbility(clear ? '' : t.ability)
    setSide('Both')
    if (window.innerWidth < 960)
      document.getElementById('tactical')?.scrollIntoView({ behavior: 'smooth' })
  }
  const active = op
    ? 'Operator · ' + windows[period]
    : [
        agent ? title(agent) : 'All agents',
        ability ? title(ability) : 'All abilities',
        side === 'Both' ? 'Both sides' : side,
      ].join(' · ')
  return (
    <>
      <div className="workspace">
        <section id="tactical" className={'panel board ' + (expanded ? 'expanded' : '')}>
          <div className="toolbar">
            <button aria-pressed={!op} onClick={() => setOp(false)}>
              <Layers3 />
              Utility heatmap
            </button>
            <button
              aria-pressed={op}
              onClick={() => {
                setOp(true)
                select(undefined)
              }}
            >
              <Crosshair />
              Operator
            </button>
            <button
              className="switch ml-auto"
              role="switch"
              aria-checked={rays}
              onClick={() => setRays(!rays)}
            >
              <i />
              {op ? 'Sightlines' : 'Aim rays'}
            </button>
            <button
              className="expand"
              aria-label={expanded ? 'Exit full screen' : 'Full screen'}
              onClick={() => expand(!expanded)}
            >
              {expanded ? <Minimize /> : <Maximize />}
            </button>
          </div>
          <div className="layers">
            {op ? (
              <div className="windows segmented">
                {windows.map((label, i) => (
                  <button key={label} aria-pressed={period === i} onClick={() => setPeriod(i)}>
                    {label}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <Select
                  label="Agent"
                  icon={agent ? <img src={portrait(agent)} alt="" /> : <Users />}
                  options={[['', 'All agents'], ...unique(samples.map((s) => s.agent))]}
                  value={agent}
                  onChange={(v) => {
                    setAgent(v)
                    setAbility('')
                    select(undefined)
                  }}
                />
                <Select
                  label="Ability"
                  icon={<Waypoints />}
                  options={[['', 'All abilities'], ...unique(filtered.map((s) => s.ability))]}
                  value={ability}
                  onChange={(v) => {
                    setAbility(v)
                    select(undefined)
                  }}
                />
                {data.hasSides && (
                  <div className="segmented ml-auto">
                    {(['Both', 'Attack', 'Defense'] as const).map((v) => (
                      <button
                        key={v}
                        aria-pressed={v === side}
                        onClick={() => {
                          setSide(v)
                          select(undefined)
                        }}
                      >
                        {v === 'Both' ? 'All sides' : v}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
          <div className="print-only">{active}</div>
          <Radar
            key={selected?.id ?? 'free'}
            name={map.name}
            cells={cells}
            geo={geo}
            op={op}
            rays={rays}
            focus={selected?.id}
            empty={op ? 'No holder positions in this window' : 'No casts recorded for this selection'}
          />
          <div className="map-footer">
            <b>{title(map.name)}</b>
            <span>{team.name}</span>
            <span className="ml-auto">
              {op ? (
                <>
                  {w.rounds}/{profile.rounds} holder rounds ·{' '}
                  {cells.reduce((n, c) => n + (c.kills ?? 0), 0)} kills
                </>
              ) : (
                <>
                  <b>{format(casts)}</b> casts
                </>
              )}
            </span>
            {!op && (
              <span>
                {abilitySample
                  ? abilitySample.used + '/' + abilitySample.total
                  : side === 'Attack'
                    ? profile.attacker_rounds
                    : side === 'Defense'
                      ? profile.defender_rounds
                      : profile.rounds}{' '}
                rounds
              </span>
            )}
          </div>
        </section>
        <League
          geo={geo}
          trends={trends}
          team={team.name}
          selected={selected}
          onPick={pick}
          rounds={profile.rounds}
          eco={data.op.eco_below_credits}
        />
      </div>
      <Brief
        geo={geo}
        profile={profile}
        sources={sources}
        self={self}
        home={home.name}
        team={team.name}
      />
    </>
  )
}

function App({ data, controls }: { data: Data; controls: ReactNode }) {
  const { maps, teams, counts } = data.index
  const [home, setHome] = useState(
    teams.find((t) => t.name === 'Cloud9') ?? teams.find((t) => t.cloud9)!,
  )
  const [opponent, setOpponent] = useState(
    teams.find((t) => t.name === 'Sentinels') ?? teams.find((t) => t.id !== home.id)!,
  )
  const [map, setMap] = useState(maps.find((m) => m.name === 'haven') ?? maps[0])
  const [self, setSelf] = useState(false)
  const team = self ? home : opponent
  const profiles = data.op.profiles.filter((p) => p.team_id === team.id)
  const profile = profiles.find((p) => p.map === map.name)
  const options = (list: Team[]) =>
    list.map((t): [string, string] => [
      t.id,
      teams.some((v) => v.name === t.name && v.id !== t.id)
        ? t.name + ' · ' + t.games + ' games'
        : t.name,
    ])
  const lookup = (id: string) => teams.find((t) => t.id === id)!
  const changeMap = (s: string) => setMap(maps.find((m) => m.name === s)!)
  const mode = self ? 'Self-scouting' : 'Anti-strat'
  return (
    <>
      <header>
        <div className="shell flex items-center">
          <img className="brand" alt="Cloud9" src="./cloud9.svg" />
          <h1>Tactical Scouting</h1>
          <span className="game">VALORANT</span>
          <div className="summary ml-auto flex items-center">
            <Database size={15} />
            <span>
              <b>{format(counts.valid_series)}</b> series
            </span>
            <span>
              <b>{format(counts.valid_games)}</b> games
            </span>
            <span>
              <b>{format(counts.rounds)}</b> rounds
            </span>
            <span>
              <b>{format(counts.casts_gridded)}</b> casts
            </span>
          </div>
          <button className="export" disabled={!profile} onClick={() => window.print()}>
            <Download size={17} />
            Export brief
          </button>
        </div>
      </header>
      {controls}
      <main className="shell">
        <div className="command">
          <div>
            <small>Our team</small>
            <Select
              label="Our team"
              value={home.id}
              icon={<img src="./cloud9.svg" alt="" />}
              options={options(teams.filter((t) => t.cloud9))}
              onChange={(id) => {
                if (id === opponent.id) setOpponent(home)
                setHome(lookup(id))
              }}
            />
          </div>
          {!self && (
            <>
              <b className="versus">VS</b>
              <div>
                <small>Opponent</small>
                <Select
                  label="Opponent"
                  value={opponent.id}
                  icon={opponent.name === 'Sentinels' ? <img src={sentinels} alt="" /> : <Shield />}
                  options={options(teams.filter((t) => t.id !== home.id))}
                  onChange={(id) => setOpponent(lookup(id))}
                />
              </div>
            </>
          )}
          <div className="arena">
            <small>Map</small>
            <Select
              label="Map"
              value={map.name}
              icon={<img src={radar(map.name, '-banner')} alt="" />}
              options={maps.map((m) => [
                m.name,
                title(m.name) + (profiles.some((p) => p.map === m.name) ? '' : ' · No rounds'),
              ])}
              onChange={changeMap}
            />
          </div>
          <div className="mode">
            <small>Scouting mode</small>
            <div className="segmented">
              <button aria-pressed={!self} onClick={() => setSelf(false)}>
                <Crosshair />
                Anti-Strat
              </button>
              <button aria-pressed={self} onClick={() => setSelf(true)}>
                <ScanEye />
                Self-Scouting
              </button>
            </div>
          </div>
        </div>
        <h2 className="print-only">
          {home.name} {self ? '' : 'vs ' + team.name} · {title(map.name)} · {mode}
        </h2>
        {profile ? (
          <Scout key={team.id + map.name + mode} {...{ data, team, map, home, profile, self }} />
        ) : (
          <div className="panel empty">
            <h2>
              No {team.name} rounds on {title(map.name)}
            </h2>
            <p>Available maps for this team</p>
            <div className="flex flex-wrap justify-center gap-2">
              {profiles.map((p) => (
                <button key={p.map} onClick={() => changeMap(p.map)}>
                  {title(p.map)} · {p.rounds} rounds
                </button>
              ))}
            </div>
          </div>
        )}
        <footer>
          {data.index.is_synthetic_demo
            ? 'Synthetic Demo Mode (No GRID Data)'
            : 'GRID · VCT & Game Changers'}{' '}
          &nbsp; / &nbsp; {format(counts.valid_series)} series · {format(counts.valid_games)} games ·{' '}
          {format(counts.rounds)} rounds · {format(counts.casts_gridded)} casts ·{' '}
          {format(counts.supplements)} supplements
          <p className="mt-2">
            Tactical Scouting isn't endorsed by Riot Games and doesn't reflect the views or opinions of
            Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot
            Games, and all associated properties are trademarks or registered trademarks of Riot Games,
            Inc.
          </p>
        </footer>
      </main>
    </>
  )
}

function Workspace() {
  const picker = useRef<HTMLInputElement>(null)
  const [data, setData] = useState<Data>()
  const [revision, setRevision] = useState(0)
  const [imported, setImported] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  async function open(files?: File[]) {
    setBusy(true)
    setError('')
    try {
      const next = await (files ? loadFolder(files) : loadData())
      setData(next)
      setImported(!!files)
      setRevision((n) => n + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to read scouting data.')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void open()
  }, [])

  const demo = data?.index.is_synthetic_demo
  const controls = (
    <div className="source-bar shell">
      <span className={'source-pill' + (demo ? ' demo' : '')} role="status">
        <Database size={14} />
        {busy
          ? 'Loading scouting data…'
          : !data
            ? 'Scouting data unavailable'
            : demo
              ? 'Synthetic Demo Mode (No GRID Data)'
              : 'Local dataset · ' + format(data.index.counts.series_processed) + ' series processed'}
      </span>
      <div className="source-actions">
        {(!data || imported) && (
          <button disabled={busy} onClick={() => open()}>
            {data ? 'Reset' : 'Retry'}
          </button>
        )}
        <button disabled={busy} onClick={() => picker.current?.click()} aria-describedby="privacy">
          <FolderOpen size={16} /> Load Local derived/ Folder
        </button>
        <input
          hidden
          type="file"
          multiple
          {...{ webkitdirectory: '' }}
          ref={picker}
          aria-label="Local scouting exports"
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? [])
            event.currentTarget.value = ''
            if (files.length) void open(files)
          }}
        />
      </div>
      <span id="privacy">Files stay in this tab. No uploads.</span>
      {error && <p role="alert">{error} Select derived/ or its web-data/ folder.</p>}
    </div>
  )
  return data ? <App key={revision} data={data} controls={controls} /> : controls
}

createRoot(document.getElementById('root')!).render(<Workspace />)
