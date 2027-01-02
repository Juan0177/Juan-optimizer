import { syncEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { calibrateDirectStats } from '@genshin-optimizer/engine/team'
import type { ArtifactSlotKey, MainStatKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  BuildTc,
  LoadoutDatum,
  Team,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import {
  defaultTeamOptKqm,
  initCharTC,
  initTeamOpt,
} from '@genshin-optimizer/gi/db'
import type {
  TeamLink,
  TeamLinkBuild,
  TeamLinkMember,
  TeamLinkTeam,
} from './types'

/** A member's build from a link as a theorycraft build (its name and description aside) */
export function teamLinkBuildTc(
  member: TeamLinkMember,
  build: TeamLinkBuild
): Omit<BuildTc, 'name' | 'description'> {
  const base = initCharTC(member.characterKey, build.weapon.key)
  const slot = (slotKey: ArtifactSlotKey, statKey: MainStatKey) => ({
    ...build.pieces[slotKey],
    statKey,
  })
  return {
    ...base,
    character: {
      level: member.level,
      ascension: member.ascension,
      constellation: member.constellation,
      talent: { ...member.talent },
    },
    weapon: { ...build.weapon },
    artifact: {
      slots: {
        flower: slot('flower', 'hp'),
        plume: slot('plume', 'atk'),
        sands: slot('sands', build.mainStats.sands),
        goblet: slot('goblet', build.mainStats.goblet),
        circlet: slot('circlet', build.mainStats.circlet),
      },
      substats: { type: 'mid', rarity: 5, stats: { ...build.substats } },
      sets: { ...build.sets } as BuildTc['artifact']['sets'],
    },
  }
}

const ER_FILTER = JSON.stringify(['basic', 'enerRech_'])

/**
 * A new team from a link's team: each member a loadout of its own, on the link's build as a
 * theorycraft build (else the player's own gear), its Energy Recharge requirement, the enemy and
 * extra buffs; KQM's settings take the constellations, locked weapons, talents, ER, enemy and buffs
 * too. The rotation is not played here (the page does it): `rotation` stays for it. Returns the
 * team's id.
 */
export function createTeamFromLink(
  database: ArtCharDatabase,
  team: TeamLinkTeam,
  { buildName, source }: { buildName: string; source?: TeamLink['source'] }
): string {
  const added = team.members
    .map((m) => m.characterKey)
    .filter((ck) => !database.chars.get(ck))
  const loadoutData: LoadoutDatum[] = team.members.map((member) => {
    const ck = member.characterKey
    database.chars.getWithInitWeapon(ck)
    const teamCharId = database.teamChars.new(ck)
    if (member.minEnergyRecharge !== undefined) {
      const optConfigId = database.teamChars.get(teamCharId)!.optConfigId
      const statFilters =
        database.optConfigs.get(optConfigId)?.statFilters ?? {}
      database.optConfigs.set(optConfigId, {
        statFilters: {
          ...statFilters,
          [ER_FILTER]: [{ value: member.minEnergyRecharge, disabled: false }],
        },
      })
    }
    const loadout: LoadoutDatum = {
      teamCharId,
      buildType: 'equipped',
      buildId: '',
      buildTcId: '',
      compare: false,
      compareType: 'equipped',
      compareBuildId: '',
      compareBuildTcId: '',
    }
    if (!member.build) return loadout
    const buildTcId = database.buildTcs.new({
      ...teamLinkBuildTc(member, member.build),
      name: buildName,
      description: [source?.name, team.url ?? source?.url]
        .filter(Boolean)
        .join(' · '),
      srcTeamCharId: teamCharId,
      origin: 'import',
    } as BuildTc)
    if (!buildTcId) return loadout
    if (member.build.stats) {
      const buildTc = database.buildTcs.get(buildTcId)!
      const directStats = calibrateDirectStats(
        database,
        buildTc,
        member.build.stats
      )
      if (directStats) database.buildTcs.set(buildTcId, { directStats })
    }
    return { ...loadout, buildType: 'tc', buildTcId }
  })
  const keys = team.members.map((m) => m.characterKey)
  const talents = new Set(
    team.members.flatMap((m) => [m.talent.auto, m.talent.skill, m.talent.burst])
  )
  const [talent] = [...talents]
  const energyRecharge = Object.fromEntries(
    team.members.flatMap((m) =>
      m.minEnergyRecharge !== undefined
        ? [[m.characterKey, m.minEnergyRecharge]]
        : []
    )
  )
  const lockedWeapons = Object.fromEntries(
    team.members.flatMap(({ characterKey, build, isWeaponLocked }) => {
      if (!build || !isWeaponLocked) return []
      const { key, refinement } = build.weapon
      return [[characterKey, [{ key, refinement }]]]
    })
  )
  const energyCalculator = team.energy && {
    energyCalculator: {
      ...syncEnergyCalculator(keys, undefined),
      ...team.energy,
    },
  }
  const teamOpt: TeamOpt = {
    ...initTeamOpt(),
    ...structuredClone(energyCalculator),
    ...(team.rotation?.automaticEnergy
      ? { energySource: 'calculator' as const }
      : {}),
    ...(team.buffs ? { bonusStats: structuredClone(team.buffs) } : {}),
    kqm: {
      ...defaultTeamOptKqm,
      ...structuredClone(energyCalculator),
      constellations: Object.fromEntries(
        team.members.map((m) => [m.characterKey, m.constellation])
      ),
      ...(Object.keys(lockedWeapons).length ? { lockedWeapons } : {}),
      ...(talents.size === 1 && (talent === 9 || talent === 10)
        ? { talents: talent }
        : {}),
      ...(Object.keys(energyRecharge).length
        ? { energySource: 'manual' as const, energyRecharge }
        : {}),
      ...(team.enemy ? { enemy: structuredClone(team.enemy) } : {}),
      ...(team.buffs ? { bonusStats: structuredClone(team.buffs) } : {}),
    },
  }
  const description = [
    team.description,
    [source?.name, team.url ?? source?.url].filter(Boolean).join(' · '),
  ]
    .filter(Boolean)
    .join('\n\n')
  const importedFrom: NonNullable<Team['importedFrom']> = {}
  if (source?.name) importedFrom.name = source.name
  if (team.url ?? source?.url) importedFrom.url = team.url ?? source?.url
  if (added.length) importedFrom.added = added
  if (team.reference?.dps) importedFrom.referenceDps = team.reference.dps
  if (team.reference?.damage)
    importedFrom.referenceDamage = team.reference.damage
  if (team.reference?.rotationSeconds)
    importedFrom.referenceRotationSeconds = team.reference.rotationSeconds
  if (team.reference?.note) importedFrom.referenceNote = team.reference.note
  return database.teams.new({
    name: team.name,
    description,
    importedFrom,
    loadoutData,
    ...structuredClone(team.enemy),
    teamOpt: { ...teamOpt, onField: keys[0] },
    lastEdit: Date.now(),
  })
}
