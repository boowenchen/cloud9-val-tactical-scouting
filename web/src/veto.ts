import { decode, deviations, positions, title, type Arena, type Data, type Deviation, type Profile, type Source } from './data'
import { geometry, type Geometry } from './geometry'

export type AgentRole = 'Duelist' | 'Initiator' | 'Controller' | 'Sentinel'

export const AGENT_ROLES: Record<string, AgentRole> = {
  iso: 'Duelist',
  jett: 'Duelist',
  neon: 'Duelist',
  phoenix: 'Duelist',
  raze: 'Duelist',
  reyna: 'Duelist',
  waylay: 'Duelist',
  yoru: 'Duelist',
  breach: 'Initiator',
  fade: 'Initiator',
  gekko: 'Initiator',
  'kay/o': 'Initiator',
  skye: 'Initiator',
  sova: 'Initiator',
  tejo: 'Initiator',
  astra: 'Controller',
  brimstone: 'Controller',
  clove: 'Controller',
  harbor: 'Controller',
  miks: 'Controller',
  omen: 'Controller',
  viper: 'Controller',
  chamber: 'Sentinel',
  cypher: 'Sentinel',
  deadlock: 'Sentinel',
  killjoy: 'Sentinel',
  sage: 'Sentinel',
  veto: 'Sentinel',
  vyse: 'Sentinel',
}

export const ROLE_ORDER: AgentRole[] = ['Duelist', 'Initiator', 'Controller', 'Sentinel']

const OP_PRIMARY_AGENTS = new Set([
  'jett',
  'chamber',
  'yoru',
  'neon',
  'iso',
  'waylay',
  'reyna',
  'omen',
  'clove',
])

export function agentRole(agent: string): AgentRole {
  return AGENT_ROLES[agent.toLowerCase()] ?? 'Duelist'
}

export type RosterAgent = {
  agent: string
  role: AgentRole
  rounds: number
  casts: number
  abilities: number
}

export function rosterAgents(sources: Source[]): RosterAgent[] {
  const map = new Map<string, RosterAgent>()
  for (const { grid } of sources) {
    const [, , agent, , , total, flat] = grid
    let casts = 0
    for (let i = 1; i < flat.length; i += 3) casts += flat[i]
    const existing = map.get(agent)
    if (existing) {
      existing.rounds = Math.max(existing.rounds, total)
      existing.casts += casts
      existing.abilities += 1
    } else {
      map.set(agent, {
        agent,
        role: agentRole(agent),
        rounds: total,
        casts,
        abilities: 1,
      })
    }
  }
  return Array.from(map.values()).sort((a, b) => b.rounds - a.rounds || a.agent.localeCompare(b.agent))
}

export type PhaseAnchor = {
  label: string
  rounds: number
  kills: number
  zone: string | null
  topCellRounds: number
}

export type OperatorTelemetry = {
  operatorRounds: number
  openingRounds: number
  carriedRounds: number
  buyRounds: number
  midRoundPickups: number
  multiOpBuys: number
  carryRate: number | null
  postEcoRate: number | null
  earlySightlineRate: number | null
  earlyKills: number
  phaseAnchors: PhaseAnchor[]
  phaseShift: boolean
  shiftSummary: string
  opRolePool: RosterAgent[]
}

const WINDOW_SHORT = ['0–20s', '20–40s', '40s+']

export function operatorTelemetry(
  profile: Profile,
  geo: Geometry,
  sources: Source[],
): OperatorTelemetry {
  const openingRounds = profile.opening ?? profile.operator_rounds
  const carriedRounds = profile.carried ?? 0
  const newUnits = profile.new_units ?? profile.buys
  const midRoundPickups = Math.max(0, profile.operator_rounds - openingRounds)
  const multiOpBuys = Math.max(0, newUnits - profile.buys)
  const carryRate = profile.operator_rounds > 0 ? carriedRounds / profile.operator_rounds : null
  const postEcoRate =
    (profile.after_eco ?? 0) >= 5
      ? (profile.after_eco_buys ?? 0) / (profile.after_eco ?? 1)
      : null
  const earlySightlineRate =
    profile.rounds > 0 ? profile.windows[0].rounds / profile.rounds : null

  const phaseAnchors: PhaseAnchor[] = profile.windows.map((period, idx) => {
    const cells = positions(period)
    const kills = cells.reduce((sum, c) => sum + (c.kills ?? 0), 0)
    if (!cells.length) {
      return { label: WINDOW_SHORT[idx], rounds: period.rounds, kills, zone: null, topCellRounds: 0 }
    }
    const top = cells.reduce((best, c) => (c.count > best.count ? c : best), cells[0])
    return {
      label: WINDOW_SHORT[idx],
      rounds: period.rounds,
      kills,
      zone: geo.location(top.id),
      topCellRounds: top.count,
    }
  })

  const activeZones = phaseAnchors.map((a) => a.zone).filter((z): z is string => z !== null)
  const uniqueZones = Array.from(new Set(activeZones))
  const phaseShift = uniqueZones.length >= 2
  const shiftSummary = !activeZones.length
    ? 'No holder positions recorded'
    : phaseShift
      ? uniqueZones.slice(0, 3).join(' → ')
      : `Static anchor · ${uniqueZones[0]}`

  const opRolePool = rosterAgents(sources)
    .filter((r) => OP_PRIMARY_AGENTS.has(r.agent))
    .slice(0, 4)

  return {
    operatorRounds: profile.operator_rounds,
    openingRounds,
    carriedRounds,
    buyRounds: profile.buys,
    midRoundPickups,
    multiOpBuys,
    carryRate,
    postEcoRate,
    earlySightlineRate,
    earlyKills: phaseAnchors[0]?.kills ?? 0,
    phaseAnchors,
    phaseShift,
    shiftSummary,
    opRolePool,
  }
}

export type VetoTag = 'PICK' | 'BAN' | 'CONTESTED' | 'LOW SAMPLE'

export type ExploitableHabit = {
  agent: string
  ability: string
  location: string
  delta: number
  hits: number
  total: number
  significant: boolean
}

export type VetoRow = {
  map: Arena
  homeRounds: number
  oppRounds: number
  homeSigCount: number
  oppSigCount: number
  homeEarlyOpRate: number | null
  oppEarlyOpRate: number | null
  earlyOpDeltaPp: number | null
  homePostEcoRate: number | null
  oppPostEcoRate: number | null
  postEcoDeltaPp: number | null
  oppMidRoundOpPickups: number
  oppTopHabit: ExploitableHabit | null
  homeTopLeak: ExploitableHabit | null
  edgeScore: number
  tag: VetoTag
  rationale: string
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}

function topHabitFromDeviations(
  devs: Deviation[],
  geo: Geometry,
): ExploitableHabit | null {
  if (!devs.length) return null
  const sorted = [...devs].sort((a, b) => {
    const sigDiff = Number(b.p < 0.05) - Number(a.p < 0.05)
    return sigDiff !== 0 ? sigDiff : b.delta - a.delta
  })
  const top = sorted[0]
  return {
    agent: top.agent,
    ability: top.ability,
    location: geo.location(top.id),
    delta: top.delta,
    hits: top.hits,
    total: top.total,
    significant: top.p < 0.05,
  }
}

function fallbackRepeatHabit(
  data: Data,
  teamId: string,
  mapName: string,
  geo: Geometry,
): ExploitableHabit | null {
  const sources = data.sources.filter(({ grid }) => grid[0] === teamId && grid[1] === mapName)
  let best: (ExploitableHabit & { score: number }) | null = null
  for (const s of sources) {
    const sample = decode(s, 'Both')
    if (sample.total < 5) continue
    for (const c of sample.cells) {
      const rounds = c.rounds ?? c.count
      const score = rounds / (sample.total + 10)
      if (rounds >= 3 && (!best || score > best.score)) {
        best = {
          agent: sample.agent,
          ability: sample.ability,
          location: geo.location(c.id),
          delta: (100 * rounds) / sample.total,
          hits: rounds,
          total: sample.total,
          significant: false,
          score,
        }
      }
    }
  }
  if (!best) return null
  const { score: _ignored, ...habit } = best
  return habit
}

const TAG_ORDER: Record<VetoTag, number> = {
  PICK: 0,
  CONTESTED: 1,
  BAN: 2,
  'LOW SAMPLE': 3,
}

export function buildVetoMatrix(
  data: Data,
  homeId: string,
  opponentId: string,
): VetoRow[] {
  const byTeamMap = new Map<string, Profile>()
  for (const p of data.op.profiles) {
    byTeamMap.set(p.team_id + '\0' + p.map, p)
  }

  const rows: VetoRow[] = data.index.maps.map((map) => {
    const geo = geometry(map, data.index.bin_cm)
    const homeP = byTeamMap.get(homeId + '\0' + map.name)
    const oppP = byTeamMap.get(opponentId + '\0' + map.name)
    const homeRounds = homeP?.rounds ?? 0
    const oppRounds = oppP?.rounds ?? 0

    const homeDevs = deviations(data, homeId, map)
    const oppDevs = deviations(data, opponentId, map)
    const homeSigCount = homeDevs.filter((d) => d.p < 0.05).length
    const oppSigCount = oppDevs.filter((d) => d.p < 0.05).length

    const oppTopHabit =
      topHabitFromDeviations(oppDevs, geo) ??
      (oppRounds > 0 ? fallbackRepeatHabit(data, opponentId, map.name, geo) : null)
    const homeTopLeak = topHabitFromDeviations(homeDevs, geo)

    const homeEarlyOpRate =
      homeP && homeP.rounds > 0 ? (100 * homeP.windows[0].rounds) / homeP.rounds : null
    const oppEarlyOpRate =
      oppP && oppP.rounds > 0 ? (100 * oppP.windows[0].rounds) / oppP.rounds : null
    const earlyOpDeltaPp =
      homeEarlyOpRate !== null && oppEarlyOpRate !== null
        ? oppEarlyOpRate - homeEarlyOpRate
        : null

    const homePostEcoRate =
      homeP && (homeP.after_eco ?? 0) >= 5
        ? (100 * (homeP.after_eco_buys ?? 0)) / (homeP.after_eco ?? 1)
        : null
    const oppPostEcoRate =
      oppP && (oppP.after_eco ?? 0) >= 5
        ? (100 * (oppP.after_eco_buys ?? 0)) / (oppP.after_eco ?? 1)
        : null
    const postEcoDeltaPp =
      homePostEcoRate !== null && oppPostEcoRate !== null
        ? oppPostEcoRate - homePostEcoRate
        : null

    const oppMidRoundOpPickups = oppP
      ? Math.max(0, oppP.operator_rounds - (oppP.opening ?? oppP.operator_rounds))
      : 0

    let tag: VetoTag
    let edgeScore = 0
    let rationale = ''

    if (homeRounds < 20 && oppRounds < 20) {
      tag = 'LOW SAMPLE'
      edgeScore = 0
      rationale = `Low sample (${homeRounds} vs ${oppRounds} rds); insufficient film for veto leverage.`
    } else if (homeRounds === 0 && oppRounds >= 24) {
      tag = 'BAN'
      edgeScore = -5
      const opNote =
        oppEarlyOpRate !== null && oppEarlyOpRate >= 8
          ? ` and ${oppEarlyOpRate.toFixed(1)}% early Op presence`
          : ''
      rationale = `0 recorded rounds on map vs opponent's ${oppRounds} rds${opNote}.`
    } else if (oppRounds === 0 && homeRounds >= 24) {
      tag = 'PICK'
      edgeScore = 5
      rationale = `Comfort advantage: ${homeRounds} recorded rounds vs opponent's 0 rds.`
    } else {
      const prepTerm = (oppSigCount - homeSigCount) * 1.5
      let volumeTerm = clamp((homeRounds - oppRounds) / 80, -2.0, 2.0)
      if (homeRounds < 30 && oppRounds >= 100) volumeTerm -= 1.2
      if (oppRounds < 30 && homeRounds >= 100) volumeTerm += 1.2
      // Negative earlyOpDeltaPp means our team holds stronger opening Op presence.
      const opTerm =
        earlyOpDeltaPp !== null ? clamp(-earlyOpDeltaPp / 10, -1.5, 1.5) : 0
      const ecoTerm =
        postEcoDeltaPp !== null ? clamp(-postEcoDeltaPp / 25, -0.5, 0.5) : 0
      const habitTerm = clamp(
        ((oppTopHabit?.delta ?? 0) - (homeTopLeak?.delta ?? 0)) / 30,
        -0.75,
        0.75,
      )

      edgeScore = Number((prepTerm + volumeTerm + opTerm + ecoTerm + habitTerm).toFixed(2))
      if (edgeScore >= 1.25) tag = 'PICK'
      else if (edgeScore <= -1.25) tag = 'BAN'
      else tag = 'CONTESTED'

      const reasons: string[] = []
      if (oppSigCount !== homeSigCount) {
        reasons.push(
          oppSigCount > homeSigCount
            ? `Opponent exposes ${oppSigCount} sig. habits vs our ${homeSigCount}`
            : `We expose ${homeSigCount} sig. leaks vs opponent's ${oppSigCount}`,
        )
      } else if (oppSigCount > 0) {
        reasons.push(`Both sides show ${oppSigCount} sig. habits`)
      }
      if (earlyOpDeltaPp !== null && Math.abs(earlyOpDeltaPp) >= 5) {
        reasons.push(
          earlyOpDeltaPp < 0
            ? `we hold +${Math.abs(earlyOpDeltaPp).toFixed(1)} pp 0–20s Op edge`
            : `opponent holds +${earlyOpDeltaPp.toFixed(1)} pp 0–20s Op pressure`,
        )
      }
      if (homeRounds < 30 && oppRounds >= 100) {
        reasons.push(`thin map pool (${homeRounds} vs ${oppRounds} rds)`)
      } else if (oppTopHabit) {
        reasons.push(
          `target ${title(oppTopHabit.agent)} ${title(oppTopHabit.ability)} @ ${oppTopHabit.location}`,
        )
      }
      rationale = reasons.length
        ? reasons.join('; ') + '.'
        : `Balanced profile (${homeRounds} vs ${oppRounds} rds).`
    }

    return {
      map,
      homeRounds,
      oppRounds,
      homeSigCount,
      oppSigCount,
      homeEarlyOpRate,
      oppEarlyOpRate,
      earlyOpDeltaPp,
      homePostEcoRate,
      oppPostEcoRate,
      postEcoDeltaPp,
      oppMidRoundOpPickups,
      oppTopHabit,
      homeTopLeak,
      edgeScore,
      tag,
      rationale,
    }
  })

  return rows.sort((a, b) => {
    const orderDiff = TAG_ORDER[a.tag] - TAG_ORDER[b.tag]
    if (orderDiff !== 0) return orderDiff
    if (a.tag === 'BAN') return a.edgeScore - b.edgeScore
    return b.edgeScore - a.edgeScore || b.oppRounds - a.oppRounds
  })
}
