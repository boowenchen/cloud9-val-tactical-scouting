import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { loadData, type Profile, type Source } from './data'
import { geometry } from './geometry'
import { agentRole, buildVetoMatrix, operatorTelemetry, rosterAgents } from './veto'

async function loadFrom(path: string) {
  return loadData(async (url) => {
    const file = path + String(url).split('/').pop()
    return existsSync(file) ? new Response(readFileSync(file)) : new Response(null, { status: 404 })
  })
}

describe('Role and roster derivation', () => {
  test('maps known VALORANT agents including newer releases to valid roles', () => {
    expect(agentRole('jett')).toBe('Duelist')
    expect(agentRole('waylay')).toBe('Duelist')
    expect(agentRole('sova')).toBe('Initiator')
    expect(agentRole('tejo')).toBe('Initiator')
    expect(agentRole('omen')).toBe('Controller')
    expect(agentRole('clove')).toBe('Controller')
    expect(agentRole('killjoy')).toBe('Sentinel')
    expect(agentRole('vyse')).toBe('Sentinel')
  })

  test('aggregates roster agents with max round denominator and total casts', () => {
    const sources: Source[] = [
      { grid: ['t', 'haven', 'omen', 'dark-cover', 10, 40, [1, 12, 10], btoa('\x80\x80\x80')] },
      { grid: ['t', 'haven', 'omen', 'paranoia', 8, 40, [2, 8, 8], btoa('\x80\x80\x80')] },
      { grid: ['t', 'haven', 'jett', 'tailwind', 20, 48, [3, 25, 20], btoa('\x80\x80\x80')] },
    ]
    const roster = rosterAgents(sources)
    expect(roster.map((r) => r.agent)).toEqual(['jett', 'omen'])
    expect(roster[1]).toMatchObject({ agent: 'omen', role: 'Controller', rounds: 40, casts: 20, abilities: 2 })
  })
})

describe('Operator holder and phase transfer telemetry', () => {
  test('detects mid-round pickup/transfer, dual-Op buys, and phase anchor shift', async () => {
    const data = await loadFrom('public/demo/')
    const haven = data.index.maps.find((m) => m.name === 'haven')!
    const geo = geometry(haven, data.index.bin_cm)
    const profile: Profile = {
      team_id: 'demo-1',
      map: 'haven',
      rounds: 50,
      operator_rounds: 12,
      opening: 10,
      carried: 6,
      buys: 4,
      new_units: 5,
      attacker_rounds: 25,
      defender_rounds: 25,
      attacker_buys: 1,
      defender_buys: 3,
      after_eco: 10,
      after_eco_buys: 3,
      after_non_eco: 35,
      after_non_eco_buys: 1,
      windows: [
        { rounds: 10, positions: [120, 8], sightlines: [120, 3, 3, 100, 0] },
        { rounds: 8, positions: [300, 6], sightlines: [] },
        { rounds: 5, positions: [420, 4], sightlines: [] },
      ],
    }
    const sources = data.sources.filter(({ grid }) => grid[0] === 'demo-1' && grid[1] === 'haven')
    const t = operatorTelemetry(profile, geo, sources)
    expect(t.midRoundPickups).toBe(2)
    expect(t.multiOpBuys).toBe(1)
    expect(t.carryRate).toBeCloseTo(0.5, 5)
    expect(t.postEcoRate).toBeCloseTo(0.3, 5)
    expect(t.earlyKills).toBe(3)
    expect(t.phaseShift).toBe(true)
    expect(t.shiftSummary).toContain('→')
    expect(t.opRolePool.some((a) => a.agent === 'jett')).toBe(true)
  })
})

describe('Pre-Match Veto & Vulnerability Matrix', () => {
  test('produces deterministic rows across all synthetic demo maps', async () => {
    const data = await loadFrom('public/demo/')
    const [home, opp] = data.index.teams
    const rows = buildVetoMatrix(data, home.id, opp.id)
    expect(rows).toHaveLength(data.index.maps.length)
    for (const row of rows) {
      expect(row.homeRounds).toBe(96)
      expect(row.oppRounds).toBe(96)
      expect(['PICK', 'BAN', 'CONTESTED', 'LOW SAMPLE']).toContain(row.tag)
      expect(row.oppTopHabit).not.toBeNull()
      expect(row.rationale.length).toBeGreaterThan(10)
    }
  })

  test('flags unplayed opponent comfort map as BAN and our exclusive comfort map as PICK', async () => {
    const data = await loadFrom('public/demo/')
    const [home, opp] = data.index.teams
    const modified = {
      ...data,
      op: {
        ...data.op,
        profiles: data.op.profiles.filter(
          (p) => !(p.team_id === home.id && p.map === 'haven') && !(p.team_id === opp.id && p.map === 'ascent'),
        ),
      },
    }
    const rows = buildVetoMatrix(modified, home.id, opp.id)
    const haven = rows.find((r) => r.map.name === 'haven')!
    const ascent = rows.find((r) => r.map.name === 'ascent')!
    expect(haven.tag).toBe('BAN')
    expect(haven.homeRounds).toBe(0)
    expect(haven.oppRounds).toBe(96)
    expect(ascent.tag).toBe('PICK')
    expect(ascent.homeRounds).toBe(96)
    expect(ascent.oppRounds).toBe(0)
    // PICK rows sort before BAN rows
    expect(rows.indexOf(ascent)).toBeLessThan(rows.indexOf(haven))
  })

  test.skipIf(!existsSync('../derived/web-data/index.json'))(
    'computes full 13-map Cloud9 vs Sentinels veto matrix on real 857-series aggregate data',
    async () => {
      const data = await loadFrom('../derived/web-data/')
      const c9 = data.index.teams.find((t) => t.name === 'Cloud9')!
      const sen = data.index.teams.find((t) => t.name === 'Sentinels')!
      const rows = buildVetoMatrix(data, c9.id, sen.id)
      expect(rows).toHaveLength(13)

      const byMap = new Map(rows.map((r) => [r.map.name, r]))
      expect(byMap.get('haven')?.tag).toBe('PICK')
      expect(byMap.get('haven')?.oppSigCount).toBe(2)
      expect(byMap.get('pearl')?.tag).toBe('PICK')
      expect(byMap.get('sunset')?.tag).toBe('BAN')
      expect(byMap.get('sunset')?.homeRounds).toBe(0)
      expect(byMap.get('sunset')?.oppRounds).toBe(167)
      expect(byMap.get('corrode')?.tag).toBe('BAN')
      expect(byMap.get('split')?.tag).toBe('BAN')
      expect(byMap.get('breeze')?.tag).toBe('LOW SAMPLE')
      expect(byMap.get('summit')?.tag).toBe('LOW SAMPLE')
      // Confirm mid-round pickup transfer count is populated on Sentinels Lotus
      expect(byMap.get('lotus')?.oppMidRoundOpPickups).toBeGreaterThan(0)
    },
    20000,
  )
})
