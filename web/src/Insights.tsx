import { portrait } from './artwork'
import {
  Activity,
  BadgeCheck,
  Banknote,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  MapPin,
  Shield,
  Swords,
  X,
} from 'lucide-react'
import { useRef } from 'react'
import { decode, format, title, type Deviation, type Profile, type Source } from './data'
import type { Geometry } from './geometry'

type Context = { geo: Geometry; trends: Deviation[]; team: string }
type LeagueProps = Context & {
  eco: number
  onPick: (t: Deviation) => void
  selected?: Deviation
  rounds: number
  filterLabel?: string
  onClearFilter?: () => void
}
export function League({
  geo,
  trends,
  team,
  onPick,
  selected,
  rounds,
  eco,
  filterLabel,
  onClearFilter,
}: LeagueProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <aside className="panel league">
      <div className="panel-title">
        <Activity className="accent" />
        <h2>Team vs League</h2>
        <button
          className="ml-auto"
          aria-label="About league comparisons"
          onClick={() => dialog.current?.showModal()}
        >
          <CircleHelp />
        </button>
      </div>
      <div className="key flex items-center gap-4">
        <span className="truncate">
          <i />
          {team}
        </span>
        <span>
          <i />
          League
        </span>
        <small className="ml-auto shrink-0">{format(rounds)} rounds</small>
      </div>
      {filterLabel && (
        <div className="filter-banner">
          <span>Filtered: {filterLabel}</span>
          {onClearFilter && (
            <button type="button" onClick={onClearFilter}>
              Show all
            </button>
          )}
        </div>
      )}
      <dialog ref={dialog} aria-label="Reading the data">
        <div className="flex items-center justify-between">
          <h2>Reading the data</h2>
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <p>
          Each card compares the share of rounds with a cast from one 5 m cell when that agent played.
          League includes all other teams in the selected dataset on the map. Gaps are in percentage
          points (pp).
        </p>
        <p>
          The three largest positive gaps require 10 team agent rounds, 50 peer agent rounds, three team
          hits and at least +5 pp. The comparison covers both sides and all opponents, independent of map
          layers. Select a card to locate it.
        </p>
        <p>
          “Significant” means a one-sided Fisher exact test passed 0.05 after Bonferroni correction
          across all map cells and agent–ability pairs on this map. Other results are descriptive. Rounds
          within a series may be correlated.
        </p>
        <p>
          The heatmap shows relative density. Callouts approximate the nearest named area. Arrows project
          cast-weighted mean aim onto the ground plane. Select a cell to see the 3D vector. The feed has
          no landing points. Brief cards rank repeat origins by hits divided by agent rounds plus ten,
          with at least two hits in five or more agent rounds.
        </p>
        <p>
          Operator positions count holder rounds per cell. Arrows show mean kill displacement. Time
          starts at freeze end. A 40s+ round may have no plant. A buy indicates a net inventory gain
          during freeze. Eco comparisons use consecutive rounds on the same side and a team loadout below{' '}
          {format(eco)} credits.
        </p>
      </dialog>
      {trends.map((t) => (
        <button
          className={'trend ' + (selected === t ? 'selected' : '')}
          key={t.ability + t.id + t.agent}
          onClick={() => onPick(t)}
        >
          <div className="flex items-center gap-3">
            <img src={portrait(t.agent)} alt={title(t.agent)} />
            <div className="min-w-0">
              <h3>{title(t.ability)}</h3>
              <div className="place">
                <MapPin size={13} />
                {geo.location(t.id)}
              </div>
            </div>
            <div className="delta ml-auto shrink-0">
              +{t.delta.toFixed(1)} <span>pp</span>
            </div>
            <ChevronRight className="chevron" size={16} />
          </div>
          <div className="bars">
            {[
              [t.hits, t.total],
              [t.others, t.pool],
            ].map(([hits, total], i) => (
              <div
                key={i}
                className="flex items-center gap-3"
                title={format(hits) + ' / ' + format(total) + ' rounds'}
              >
                <div className="track">
                  <i style={{ width: (100 * hits) / total + '%' }} />
                </div>
                <b>{((100 * hits) / total).toFixed(1)}%</b>
              </div>
            ))}
          </div>
          <div className="evidence flex flex-wrap gap-2 items-center">
            <span>
              {t.hits}/{t.total} rounds
            </span>
            <span>
              League {format(t.others)}/{format(t.pool)}
            </span>
            {t.p < 0.05 && (
              <em title={'Adjusted p = ' + t.p.toPrecision(3)}>
                <BadgeCheck size={14} />
                Significant
              </em>
            )}
          </div>
        </button>
      ))}
      {!trends.length && (
        <p className="p-6 text-sm text-slate-400">
          {filterLabel
            ? 'No league comparison cards match the active ' + filterLabel + ' filter.'
            : 'No utility cells meet the comparison thresholds for this sample.'}
        </p>
      )}
    </aside>
  )
}

function repeated(sources: Source[], side: 'Attack' | 'Defense', geo: Geometry) {
  let best:
    { ability: string; where: string; what: string; n: number; total: number; score: number } | undefined
  for (const s of sources) {
    if (!s.split) continue
    const sample = decode(s, side)
    if (sample.total < 5) continue
    for (const cell of sample.cells) {
      // Rank repeat counts with a small-sample penalty, without summing cell rounds.
      const n = cell.rounds!,
        score = n / (sample.total + 10)
      if (n >= 2 && (!best || score > best.score)) {
        best = {
          ability: sample.ability,
          where: geo.location(cell.id),
          what: title(sample.agent) + ' · ' + title(sample.ability),
          n,
          total: sample.total,
          score,
        }
      }
    }
  }
  return best
}

// Match the counter to the ability, without assuming where the cast landed.
function adjustment(ability: string, self: boolean, attacking: boolean) {
  const screen = [
    'toxic-screen',
    'poison-cloud',
    'cyber-cage',
    'dark-cover',
    'stars',
    'sky-smoke',
    'nebula-dissipate',
    'ruse',
  ]
  const setup = [
    'trapwire',
    'turret',
    'shear',
    'spycam',
    'trademark',
    'razorvine',
    'alarmbot',
    'nanoswarm',
    'sonic-sensor',
  ]
  const scan = ['recon-bolt', 'haunt', 'zero-point', 'prowler', 'stealth-drone', 'owl-drone']
  if (screen.includes(ability)) {
    if (self)
      return attacking
        ? 'Show the same cover on a fake. Keep the spike off the first wave and test the rotation.'
        : 'Delay the first activation until contact. Hold a second angle for the push through cover.'
    return attacking
      ? 'Draw out the first smoke with a probe. Regroup and flash through as it fades.'
      : 'Hold both exits from the smoke. Wait for spike contact before calling the rotate.'
  }
  if (setup.includes(ability)) {
    if (self)
      return attacking
        ? 'Change the flank setup and leave a late lurker to catch the usual clear.'
        : 'Move the setup off the standard clear. Play a second angle to punish the drone.'
    return attacking
      ? 'Drone ahead of entry. Clear the setup before sending the second player through.'
      : 'Check for flank utility before pushing out. Pair the flank with a teammate holding the exit.'
  }
  if (scan.includes(ability)) {
    if (self)
      return attacking
        ? 'Delay the scan until the entry pair is ready to swing on its contact.'
        : 'Change the first scan timing. Save the next information tool for the re-hit.'
    return attacking
      ? 'Bait the early scan with one player. Keep the pack out of view for the second hit.'
      : 'Play off the first scan. Swing as a pair when the entry player follows it.'
  }
  if (self)
    return attacking
      ? 'Vary the release timing or show a second origin before the execute.'
      : 'Change the first contact angle and prepare a teammate to trade.'
  return attacking
    ? 'Probe for the usual cast before committing. Hold a flash for the clear.'
    : 'Spot the cast, then fall back into a crossfire. Confirm the spike before rotating.'
}

type BriefProps = {
  geo: Geometry
  profile: Profile
  sources: Source[]
  self: boolean
  home: string
  team: string
}
export function Brief({ geo, profile: p, sources, self, home, team }: BriefProps) {
  const attack = repeated(sources, self ? 'Attack' : 'Defense', geo)
  const defense = repeated(sources, self ? 'Defense' : 'Attack', geo)
  const ecoBuys = p.after_eco_buys ?? 0,
    nonEcoBuys = p.after_non_eco_buys ?? 0
  const ecoRounds = p.after_eco ?? 0,
    otherRounds = p.after_non_eco ?? 0
  const afterEco = ecoRounds >= 5 && (otherRounds < 5 || ecoBuys / ecoRounds >= nonEcoBuys / otherRounds)
  const trigger = afterEco ? 'an eco' : 'a non-eco'
  const total = afterEco ? ecoRounds : otherRounds,
    buys = afterEco ? ecoBuys : nonEcoBuys
  const cards = [
    {
      icon: Swords,
      label: self ? 'Attack review' : 'Attack counter',
      read: attack,
      play: attack && adjustment(attack.ability, self, true),
    },
    {
      icon: Shield,
      label: self ? 'Defense review' : 'Defense setup',
      read: defense,
      play: defense && adjustment(defense.ability, self, false),
    },
    {
      icon: Banknote,
      label: 'Eco / Operator',
      read: total
        ? {
            what: buys ? 'Operator buy after ' + trigger : 'No Operator buys after ' + trigger,
            where: '',
            n: buys,
            total,
          }
        : undefined,
      play:
        buys < 2 || buys / total < 0.05
          ? 'Rare buy in this sample. Confirm the loadout before changing the default.'
          : self
            ? 'Mix in a rifle buy or change the opening angle to hide the Operator timing.'
            : 'Check long angles with recon and smoke the first sightline before crossing.',
    },
  ]
  return (
    <section className="brief">
      <div className="flex items-center gap-2.5 mb-4">
        <ClipboardList className="accent" />
        <h2>{self ? 'Self-scouting' : 'Anti-strat'} brief</h2>
        <span className="brief-for">
          {home}
          {!self && ' vs ' + team} · {title(p.map)}
        </span>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {cards.map(({ icon: Icon, label, read, play }) => (
          <article className="panel" key={label}>
            <div className="flex items-center gap-2">
              <Icon size={18} />
              <h3>{label}</h3>
              <span className="badge ml-auto">
                {read ? read.n + '/' + read.total + ' rounds' : 'Low sample'}
              </span>
            </div>
            {read ? (
              <>
                <p>
                  <strong>{read.what}</strong>
                  {read.where && ' from ' + read.where}
                </p>
                <ul>
                  <li>{play}</li>
                </ul>
              </>
            ) : (
              <p>Insufficient evidence for this adjustment.</p>
            )}
            {label === 'Eco / Operator' && (
              <small>
                After eco {ecoBuys}/{ecoRounds} · After non-eco {nonEcoBuys}/{otherRounds}
              </small>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}
