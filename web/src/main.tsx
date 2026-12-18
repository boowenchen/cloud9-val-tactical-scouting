import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeftRight,
  ChevronDown,
  Crosshair,
  Database,
  Download,
  Filter,
  FolderOpen,
  Grid2x2,
  Layers3,
  Maximize,
  Minimize,
  Route,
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
import { VetoMatrix } from './VetoMatrix'
import {
  agentRole,
  operatorTelemetry,
  ROLE_ORDER,
  rosterAgents,
  type AgentRole,
} from './veto'
import './style.css'

function Select({
  label,
  icon,
  value,
  options,
  onChange,
  disabled,
  className,
}: {
  label: string
  icon?: ReactNode
  value: string
  options: [string, string][]
  onChange: (s: string) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <label className={'select' + (className ? ' ' + className : '')}>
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
  const [role, setRole] = useState<'' | AgentRole>('')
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
  const roster = useMemo(() => rosterAgents(sources), [sources])
  const availableRoles = useMemo(
    () => ROLE_ORDER.filter((r) => roster.some((a) => a.role === r)),
    [roster],
  )
  const roleRoster = useMemo(
    () => (role ? roster.filter((a) => a.role === role) : roster),
    [roster, role],
  )
  const samples = useMemo(() => sources.map((s) => decode(s, side)), [sources, side])
  const roleSamples = useMemo(
    () => (role ? samples.filter((s) => agentRole(s.agent) === role) : samples),
    [samples, role],
  )
  const filtered = roleSamples.filter((s) => !agent || agent === s.agent)
  const visibleTrends = useMemo(() => {
    if (op || (!role && !agent)) return trends
    return trends.filter(
      (t) => (!role || agentRole(t.agent) === role) && (!agent || t.agent === agent),
    )
  }, [op, role, agent, trends])
  const filterLabel =
    !op && (agent || role)
      ? [role || '', agent ? title(agent) : ''].filter(Boolean).join(' · ')
      : undefined
  const telemetry = useMemo(
    () => operatorTelemetry(profile, geo, sources),
    [profile, geo, sources],
  )
  const w = profile.windows[period]
  const cells = useMemo(
    () =>
      op
        ? positions(w)
        : combine(
            roleSamples.filter(
              (s) => (!agent || agent === s.agent) && (!ability || ability === s.ability),
            ),
          ),
    [op, w, roleSamples, agent, ability],
  )
  const abilitySample = filtered.find((s) => s.ability === ability)
  const casts = cells.reduce((n, c) => n + c.count, 0)
  function pick(t: Deviation) {
    const clear = t === selected
    select(clear ? undefined : t)
    setOp(false)
    setRole('')
    setAgent(clear ? '' : t.agent)
    setAbility(clear ? '' : t.ability)
    setSide('Both')
    if (window.innerWidth < 960)
      document.getElementById('tactical')?.scrollIntoView({ behavior: 'smooth' })
  }
  const active = op
    ? 'Operator · ' + windows[period]
    : [
        role ? role : 'All roles',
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
              <div className="op-controls">
                <div className="windows segmented">
                  {windows.map((label, i) => (
                    <button key={label} aria-pressed={period === i} onClick={() => setPeriod(i)}>
                      {label}
                    </button>
                  ))}
                </div>
                <div className="op-telemetry" aria-label="Operator holder and phase transfer telemetry">
                  <span className={'op-badge ' + (telemetry.phaseShift ? 'shift' : '')}>
                    <Route size={13} />
                    {telemetry.phaseShift
                      ? 'Phase Shift: ' + telemetry.shiftSummary
                      : telemetry.shiftSummary}
                  </span>
                  <span
                    className={
                      'op-badge ' + (telemetry.midRoundPickups > 0 ? 'transfer' : 'neutral')
                    }
                    title="Rounds where the team held or scored an Operator kill without opening freeze-end with one (mid-round drop recovery or enemy pickup transfer)"
                  >
                    <ArrowLeftRight size={13} />
                    {telemetry.midRoundPickups > 0
                      ? `Mid-round pickup/transfer: ${telemetry.midRoundPickups}/${telemetry.operatorRounds} Op rds`
                      : telemetry.operatorRounds > 0
                        ? `Freeze-end open: ${telemetry.openingRounds}/${telemetry.operatorRounds} Op rds`
                        : 'No Op rounds recorded'}
                  </span>
                  {telemetry.multiOpBuys > 0 && (
                    <span className="op-badge transfer">
                      Dual-Op buy: +{telemetry.multiOpBuys}
                    </span>
                  )}
                  {telemetry.carryRate !== null && (
                    <span className="op-badge neutral">
                      Carry {telemetry.carriedRounds}/{telemetry.operatorRounds} (
                      {Math.round(telemetry.carryRate * 100)}%)
                    </span>
                  )}
                  {telemetry.opRolePool.length > 0 && (
                    <span className="op-role-pool" title="Primary sniper-role agents observed in this team's map utility sample">
                      <small>Map Op-role pool:</small>
                      {telemetry.opRolePool.map((a) => (
                        <span key={a.agent} className="op-agent-chip">
                          <img src={portrait(a.agent)} alt={title(a.agent)} />
                          {title(a.agent)} ({a.rounds})
                        </span>
                      ))}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <>
                <Select
                  label="Role"
                  className="role-select"
                  icon={<Filter />}
                  options={[
                    ['', 'All roles'],
                    ...availableRoles.map((r): [string, string] => [r, r]),
                  ]}
                  value={role}
                  onChange={(v) => {
                    setRole(v as '' | AgentRole)
                    setAgent('')
                    setAbility('')
                    select(undefined)
                  }}
                />
                <Select
                  label="Agent"
                  icon={agent ? <img src={portrait(agent)} alt="" /> : <Users />}
                  options={[
                    ['', role ? `All ${role}s` : 'All agents'],
                    ...roleRoster.map((a): [string, string] => [
                      a.agent,
                      `${title(a.agent)} (${a.rounds} rds)`,
                    ]),
                  ]}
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
          trends={visibleTrends}
          team={team.name}
          selected={selected}
          onPick={pick}
          rounds={profile.rounds}
          eco={data.op.eco_below_credits}
          filterLabel={filterLabel}
          onClearFilter={
            filterLabel
              ? () => {
                  setRole('')
                  setAgent('')
                  setAbility('')
                  select(undefined)
                }
              : undefined
          }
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

type ViewMode = 'anti' | 'self' | 'veto'

function App({ data, controls }: { data: Data; controls: ReactNode }) {
  const { maps, teams, counts } = data.index
  const [home, setHome] = useState(
    teams.find((t) => t.name === 'Cloud9') ?? teams.find((t) => t.cloud9)!,
  )
  const [opponent, setOpponent] = useState(
    teams.find((t) => t.name === 'Sentinels') ?? teams.find((t) => t.id !== home.id)!,
  )
  const [map, setMap] = useState(maps.find((m) => m.name === 'haven') ?? maps[0])
  const [viewMode, setViewMode] = useState<ViewMode>('anti')
  const self = viewMode === 'self'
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
  const inspectMapFromVeto = (mapName: string) => {
    changeMap(mapName)
    setViewMode('anti')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const modeLabel =
    viewMode === 'self' ? 'Self-scouting' : viewMode === 'veto' ? 'Pre-match veto' : 'Anti-strat'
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
          <button
            className="export"
            disabled={viewMode !== 'veto' && !profile}
            onClick={() => window.print()}
          >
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
          {viewMode !== 'veto' && (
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
          )}
          <div className="mode">
            <small>Scouting mode</small>
            <div className="segmented">
              <button aria-pressed={viewMode === 'anti'} onClick={() => setViewMode('anti')}>
                <Crosshair />
                Anti-Strat
              </button>
              <button aria-pressed={viewMode === 'self'} onClick={() => setViewMode('self')}>
                <ScanEye />
                Self-Scouting
              </button>
              <button aria-pressed={viewMode === 'veto'} onClick={() => setViewMode('veto')}>
                <Grid2x2 />
                Veto Matrix
              </button>
            </div>
          </div>
        </div>
        <h2 className="print-only">
          {home.name} {self ? '' : 'vs ' + opponent.name}
          {viewMode !== 'veto' ? ' · ' + title(map.name) : ''} · {modeLabel}
        </h2>
        {viewMode === 'veto' ? (
          <VetoMatrix
            data={data}
            home={home}
            opponent={opponent}
            activeMap={map.name}
            onSelectMap={inspectMapFromVeto}
          />
        ) : (
          <>
            {profile ? (
              <Scout key={team.id + map.name + modeLabel} {...{ data, team, map, home, profile, self }} />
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
            {viewMode === 'anti' && (
              <VetoMatrix
                data={data}
                home={home}
                opponent={opponent}
                activeMap={map.name}
                onSelectMap={inspectMapFromVeto}
                compact
              />
            )}
          </>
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
              : (imported ? 'Local folder · ' : 'GRID Aggregate Dataset · ') +
                format(data.index.counts.series_processed) +
                ' series processed'}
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
