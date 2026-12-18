import { useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  CircleHelp,
  Crosshair,
  Grid2x2,
  MapPin,
  ShieldAlert,
  Sparkles,
  Swords,
  X,
} from 'lucide-react'
import { portrait, radar } from './artwork'
import { format, title, type Data, type Team } from './data'
import { buildVetoMatrix, type VetoRow, type VetoTag } from './veto'

type Filter = 'ALL' | VetoTag

type Props = {
  data: Data
  home: Team
  opponent: Team
  activeMap: string
  onSelectMap: (mapName: string) => void
  compact?: boolean
}

function tagClass(tag: VetoTag) {
  if (tag === 'PICK') return 'veto-tag pick'
  if (tag === 'BAN') return 'veto-tag ban'
  if (tag === 'CONTESTED') return 'veto-tag contested'
  return 'veto-tag low'
}

function formatOpDelta(row: VetoRow) {
  if (row.earlyOpDeltaPp === null) {
    if (row.oppEarlyOpRate !== null) return `Opp ${row.oppEarlyOpRate.toFixed(1)}% · Ours —`
    if (row.homeEarlyOpRate !== null) return `Ours ${row.homeEarlyOpRate.toFixed(1)}% · Opp —`
    return 'No 0–20s Op data'
  }
  const sign = row.earlyOpDeltaPp > 0 ? '+' : ''
  return `${sign}${row.earlyOpDeltaPp.toFixed(1)} pp (${row.oppEarlyOpRate!.toFixed(1)}% vs ${row.homeEarlyOpRate!.toFixed(1)}%)`
}

export function VetoMatrix({ data, home, opponent, activeMap, onSelectMap, compact }: Props) {
  const [filter, setFilter] = useState<Filter>('ALL')
  const dialog = useRef<HTMLDialogElement>(null)

  const rows = useMemo(
    () => buildVetoMatrix(data, home.id, opponent.id),
    [data, home.id, opponent.id],
  )

  const picks = rows.filter((r) => r.tag === 'PICK')
  const bans = rows.filter((r) => r.tag === 'BAN')
  const contested = rows.filter((r) => r.tag === 'CONTESTED')
  const totalOppSig = rows.reduce((sum, r) => sum + r.oppSigCount, 0)
  const visible = filter === 'ALL' ? rows : rows.filter((r) => r.tag === filter)

  return (
    <section className={'veto-section ' + (compact ? 'mt-8' : 'mt-2')} id="veto-matrix">
      <div className="panel">
        <div className="panel-title veto-header">
          <Grid2x2 className="accent" />
          <h2>Pre-Match Veto &amp; Vulnerability Matrix</h2>
          <span className="veto-matchup">
            {home.name} vs {opponent.name} · {rows.length} maps
          </span>
          <div className="veto-filters ml-auto">
            {(
              [
                ['ALL', `All (${rows.length})`],
                ['PICK', `Pick (${picks.length})`],
                ['CONTESTED', `Contested (${contested.length})`],
                ['BAN', `Ban (${bans.length})`],
              ] as [Filter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            className="veto-help"
            aria-label="About Pre-Match Veto Matrix scoring"
            onClick={() => dialog.current?.showModal()}
          >
            <CircleHelp />
          </button>
        </div>

        <dialog ref={dialog} aria-label="Pre-Match Veto Matrix methodology">
          <div className="flex items-center justify-between">
            <h2>Veto Matrix Methodology</h2>
            <button aria-label="Close" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          <p>
            Every Pick, Ban, and Contested tag is computed deterministically from the loaded
            aggregates—with zero generative guesswork. Each map combines four observable coaching
            signals:
          </p>
          <p>
            <strong>1. Statistically significant prep leverage:</strong> Bonferroni-corrected
            upper-tail Fisher exact utility habits (<code>p &lt; 0.05</code>) exposed by the
            opponent minus our own self-scouting leaks on that map.
          </p>
          <p>
            <strong>2. Map pool volume:</strong> Recorded round depth for {home.name} versus{' '}
            {opponent.name}. Maps with 0 recorded rounds against an opponent&apos;s active pool
            (&ge; 24 rounds) are flagged <strong>BAN</strong>; the reverse is flagged{' '}
            <strong>PICK</strong>.
          </p>
          <p>
            <strong>3. Opening &amp; post-eco Operator pressure:</strong> Differential in 0–20s
            opening Operator holder rate and post-eco (&lt; {format(data.op.eco_below_credits)}{' '}
            credits) Operator buy rate. Positive values indicate heavier opponent opening pressure.
          </p>
          <p>
            <strong>4. Top exploitable habit:</strong> Highest-impact opponent cell tendency to
            anchor VOD review. Click any map row to open its full spatial heatmap and anti-strat
            brief.
          </p>
        </dialog>

        <div className="veto-kpis">
          <div className="veto-kpi pick">
            <div className="veto-kpi-head">
              <Sparkles size={15} />
              <span>Recommended Picks</span>
            </div>
            <strong>{picks.length}</strong>
            <small>{picks.length ? picks.map((r) => title(r.map.name)).join(', ') : 'None above threshold'}</small>
          </div>
          <div className="veto-kpi ban">
            <div className="veto-kpi-head">
              <ShieldAlert size={15} />
              <span>Priority Bans</span>
            </div>
            <strong>{bans.length}</strong>
            <small>{bans.length ? bans.map((r) => title(r.map.name)).join(', ') : 'No hard bans flagged'}</small>
          </div>
          <div className="veto-kpi contested">
            <div className="veto-kpi-head">
              <Swords size={15} />
              <span>Contested Maps</span>
            </div>
            <strong>{contested.length}</strong>
            <small>{contested.length ? contested.slice(0, 4).map((r) => title(r.map.name)).join(', ') : 'None'}</small>
          </div>
          <div className="veto-kpi sig">
            <div className="veto-kpi-head">
              <Crosshair size={15} />
              <span>Opp. Sig. Habits (p&lt;0.05)</span>
            </div>
            <strong>{totalOppSig}</strong>
            <small>Bonferroni-adjusted Fisher exact across {rows.length} maps</small>
          </div>
        </div>

        <div className="veto-table-wrap">
          <table className="veto-table">
            <thead>
              <tr>
                <th>Map</th>
                <th>Sample (Rds)</th>
                <th>Sig. Deltas (p&lt;0.05)</th>
                <th>Op Pressure (0–20s / Post-Eco)</th>
                <th>Top Exploitable Habit</th>
                <th>Veto Call &amp; Rationale</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const isCurrent = row.map.name === activeMap
                return (
                  <tr
                    key={row.map.name}
                    className={isCurrent ? 'active-map' : ''}
                    onClick={() => onSelectMap(row.map.name)}
                  >
                    <td>
                      <div className="veto-map-cell">
                        <img src={radar(row.map.name, '-banner')} alt="" />
                        <div>
                          <b>{title(row.map.name)}</b>
                          <small>{format(row.map.games)} dataset games</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="veto-sample">
                        <span>
                          <b>{format(row.homeRounds)}</b> vs <b>{format(row.oppRounds)}</b>
                        </span>
                        <small>Ours vs Opp</small>
                      </div>
                    </td>
                    <td>
                      <div className="veto-sig-cell">
                        <span className={'sig-chip ' + (row.oppSigCount > row.homeSigCount ? 'edge' : row.oppSigCount < row.homeSigCount ? 'risk' : '')}>
                          Opp {row.oppSigCount} · Ours {row.homeSigCount}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className="veto-op-cell">
                        <span
                          className={
                            row.earlyOpDeltaPp !== null && row.earlyOpDeltaPp >= 5
                              ? 'op-risk'
                              : row.earlyOpDeltaPp !== null && row.earlyOpDeltaPp <= -5
                                ? 'op-edge'
                                : ''
                          }
                        >
                          {formatOpDelta(row)}
                        </span>
                        <small>
                          {row.oppPostEcoRate !== null || row.homePostEcoRate !== null
                            ? `Post-eco: Opp ${row.oppPostEcoRate !== null ? row.oppPostEcoRate.toFixed(0) + '%' : '—'} vs Ours ${row.homePostEcoRate !== null ? row.homePostEcoRate.toFixed(0) + '%' : '—'}`
                            : 'Post-eco < 5 rds'}
                          {row.oppMidRoundOpPickups > 0
                            ? ` · ${row.oppMidRoundOpPickups} mid-rd Op pickup${row.oppMidRoundOpPickups > 1 ? 's' : ''}`
                            : ''}
                        </small>
                      </div>
                    </td>
                    <td>
                      {row.oppTopHabit ? (
                        <div className="veto-habit">
                          <img src={portrait(row.oppTopHabit.agent)} alt={title(row.oppTopHabit.agent)} />
                          <div className="min-w-0">
                            <div className="veto-habit-title">
                              <b>{title(row.oppTopHabit.ability)}</b>
                              <span className="veto-habit-delta">
                                +{row.oppTopHabit.delta.toFixed(1)} pp
                              </span>
                              {row.oppTopHabit.significant && (
                                <BadgeCheck size={13} className="veto-verified" aria-label="Significant p < 0.05" />
                              )}
                            </div>
                            <small>
                              <MapPin size={11} />
                              {row.oppTopHabit.location} · {row.oppTopHabit.hits}/{row.oppTopHabit.total} rds
                            </small>
                          </div>
                        </div>
                      ) : (
                        <span className="veto-none">No dominant habit</span>
                      )}
                    </td>
                    <td>
                      <div className="veto-call">
                        <div className="veto-call-head">
                          <span className={tagClass(row.tag)}>{row.tag}</span>
                          <button
                            type="button"
                            className="veto-open"
                            onClick={(e) => {
                              e.stopPropagation()
                              onSelectMap(row.map.name)
                            }}
                          >
                            Inspect
                            <ArrowRight size={13} />
                          </button>
                        </div>
                        <p>{row.rationale}</p>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!visible.length && (
                <tr>
                  <td colSpan={6} className="veto-empty">
                    No maps match the selected veto filter for this matchup.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
