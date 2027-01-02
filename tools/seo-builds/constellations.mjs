/**
 * What a character's constellations and the weapon they would wish for add to a team in a fight,
 * everyone's builds made anew
 */
import { each, lackingEnergy } from './agent.mjs'

const CONSTELLATIONS = [0, 1, 2, 3, 4, 5, 6]
/**
 * At these a rotation is searched for the main DPS, and on their weapon at the one they have in the
 * team. At C0 where that is a higher one, which its rotation can need (Hu Tao's Stamina).
 */
const SEARCHED = [0, 2, 6]
/** ...and for anyone who does less than this share of what a lower one, or a free weapon, does */
const FITS = 0.98
const SEARCH_SECONDS = 30
/** Another rotation is taken when it does this many times as much: less is a tie */
const WORTH = 1.02
/** These only add talent levels: the rotation of the constellation before stays the best */
const ONLY_LEVELS = [3, 5]

const isLimited = ({ from }) => from === 'limited banner'
const rotationOf = ({ rotation, opener }) => ({
  rotation,
  ...(opener && { opener }),
})

/**
 * The team with each constellation of a character, on weapons anyone can get, and on `weapon`. Both
 * can ask for another rotation than the team's (an attack that lasts longer, no more second Skill
 * from a Sacrificial weapon), so some are searched: for the main DPS (SEARCHED), and for anyone where
 * the team does less than with the constellation before, or than on a weapon anyone can get. Each
 * number is with the best of them. `known`: what this found before, here or in another fight.
 */
async function byConstellation(
  call,
  { character, team, weapon, fight, known, isSearched }
) {
  const { members, mainDps } = team
  const inTeam = members.find((m) => m.character === character)
  const cellsOn = (weapon) =>
    CONSTELLATIONS.map((constellation) => ({
      weapon,
      constellation,
      isTeam: !weapon && constellation === inTeam.constellation,
    }))
  const free = cellsOn()
  const onWeapon = weapon ? cellsOn(weapon) : []
  const cells = [...free, ...onWeapon]
  const knownFor = ({ weapon, constellation, isTeam }) =>
    isTeam
      ? []
      : (known?.rotations ?? []).filter(
          (each) =>
            each[weapon ? 'withWeapon' : 'free']?.includes(constellation) &&
            each.rotation !== team.rotation
        )

  const membersAt = ({ weapon, constellation }) =>
    members.map((m) =>
      m.character === character
        ? { character, constellation, ...(weapon && { weapon }) }
        : { character: m.character, constellation: m.constellation }
    )
  const play = async (cell, rotation) => ({
    ...(await call('simulate_team', {
      members: membersAt(cell),
      ...rotationOf(rotation),
      fight,
    })),
    weapon: cell.weapon,
  })
  /** Much faster: nobody's builds are made anew */
  const playOnBuildsOf = async (
    { team, weapon: worn, byItself = 1 },
    { weapon, constellation }
  ) => {
    const { dps, ...played } = await call('simulate_team', {
      ...team,
      members: team.members.map((m) =>
        m.character === character
          ? {
              ...m,
              constellation,
              weapon: weapon ?? (worn ? inTeam.weapon : m.weapon),
            }
          : m
      ),
    })
    return { ...played, dps: Math.round(dps / byItself), byItself, weapon }
  }
  /** The better one stays, where it is better by more than a tie or `isListed` for others anyway */
  const take = (cell, played, isListed) => {
    const { most, isTeam } = cell
    const isSame = played.team.rotation === most.team.rotation
    // (as they are in the team, its number and rotation hold)
    if (isSame && isTeam) return
    const least = isSame || (isListed && !isTeam) ? 1 : WORTH
    if (
      played.dps > least * most.dps &&
      lackingEnergy(played) <= lackingEnergy(most)
    )
      cell.most = played
  }

  const searched = new Set()
  const search = async (cell) => {
    const found = await call('search_rotations', {
      members: membersAt(cell),
      mainDps,
      seconds: SEARCH_SECONDS,
      ...rotationOf(cell.most.team),
      fight,
    })
    searched.add(cell.constellation)
    const played = await play(cell, found)
    take(cell, played)
    await each(
      cells.filter(
        (other) => other !== cell && !ONLY_LEVELS.includes(other.constellation)
      ),
      async (other) => {
        const { dps } = await playOnBuildsOf(played, other)
        if (dps > WORTH * Math.max(other.most.dps, other.likely?.dps ?? 0))
          other.likely = { dps, found }
      }
    )
  }
  /** The rotation that did the most on another's builds, on builds of its own */
  const playLikely = () =>
    each(
      cells.filter(({ likely }) => likely),
      async (cell) => {
        const { found } = cell.likely
        delete cell.likely
        take(cell, await play(cell, found))
      }
    )
  const before = ({ weapon, constellation }) =>
    (weapon ? onWeapon : free)[constellation - 1]
  const after = ({ weapon, constellation }) =>
    (weapon ? onWeapon : free)[constellation + 1]
  const onOther = ({ weapon, constellation }) =>
    (weapon ? free : onWeapon)[constellation]
  /** Now and then the rotation or builds of the constellation next to it, or on the other weapon, do more */
  const tryBuildsOfOthers = async ({ keepsRotations = false } = {}) => {
    for (const cell of cells)
      for (const other of [before(cell), onOther(cell), after(cell)]) {
        const isSame = other?.most.team.rotation === cell.most.team.rotation
        if (other && (isSame || !keepsRotations))
          take(cell, await playOnBuildsOf(other.most, cell), true)
      }
  }
  /** As few rotations as possible: another's stays where it does about as much */
  const settle = async () => {
    const { constellation: usual } = inTeam
    for (const [cell, ...others] of [
      ...free.slice(usual + 1).map((cell) => [cell, before(cell)]),
      ...free
        .slice(0, usual)
        .reverse()
        .map((cell) => [cell, free[cell.constellation + 1]]),
      ...onWeapon.map((cell) => [cell, before(cell), onOther(cell)]),
    ])
      for (const other of others) {
        if (!other) continue
        if (other.most.team.rotation === cell.most.team.rotation) break
        const played = await play(cell, other.most.team)
        if (
          WORTH * played.dps < cell.most.dps ||
          lackingEnergy(played) > lackingEnergy(cell.most)
        )
          continue
        cell.most = played
        break
      }
  }

  await each(cells, async (cell) => {
    cell.most = await play(cell, team)
    for (const other of knownFor(cell)) take(cell, await play(cell, other))
  })
  const isDue = (c) =>
    isSearched && !known?.searched?.includes(c) && !searched.has(c)
  if (character === mainDps)
    for (const cell of [
      ...onWeapon.filter((cell) => cell.constellation === inTeam.constellation),
      ...free.filter(
        ({ constellation: c }) =>
          SEARCHED.includes(c) &&
          c !== inTeam.constellation &&
          (c > inTeam.constellation || c === 0)
      ),
    ])
      if (isDue(cell.constellation)) await search(cell)
  await playLikely()
  await tryBuildsOfOthers()
  // (once is enough on a weapon that does less than a free one: it can just be the worse one)
  let isWeaponSearched = false
  for (const cell of cells) {
    const { constellation: c, weapon } = cell
    const doesLessThan = (other) =>
      other && cell.most.dps < FITS * other.most.dps
    const isUnfit =
      doesLessThan(before(cell)) ||
      (weapon && !isWeaponSearched && doesLessThan(onOther(cell)))
    if (!isUnfit || !isDue(c)) continue
    if (weapon) isWeaponSearched = true
    await search(cell)
  }
  await playLikely()
  await tryBuildsOfOthers()
  await settle()
  await tryBuildsOfOthers({ keepsRotations: true })
  return {
    free: free.map(({ most }) => most),
    onWeapon: onWeapon.map(({ most }) => most),
    searched: [...new Set([...(known?.searched ?? []), ...searched])].sort(),
  }
}

/**
 * The rotations that do more than the team's own, each with the constellations it does so at: on
 * weapons anyone can get, and on the one they would wish for
 */
function otherRotations(own, { free, onWeapon }) {
  const others = new Map()
  for (const [on, best] of Object.entries({ free, withWeapon: onWeapon }))
    for (const [constellation, { team }] of best.entries()) {
      const { rotation } = team
      if (rotation === own) continue
      const other = others.get(rotation) ?? rotationOf(team)
      other[on] = [...(other[on] ?? []), constellation]
      others.set(rotation, other)
    }
  return [...others.values()]
}

/** The weapon a player would wish for: their own, or the best from a limited banner without one */
async function wishedWeapon(call, character, limited) {
  const about = (name, kind) => call('get_game_data', { name, kind })
  const { signatureWeapon } = await about(character, 'character')
  if (signatureWeapon && isLimited(await about(signatureWeapon, 'weapon')))
    return { name: signatureWeapon, refinement: 1, isSignature: true }
  return limited
}

/**
 * `limited`: the best weapon for the character from a limited banner, if any is. `isSearched`:
 * whether to look for rotations where none are known.
 */
export async function upgradesOf(
  call,
  { character, team, limited, fight, known, isSearched }
) {
  const wished = await wishedWeapon(call, character, limited)
  const played = await byConstellation(call, {
    character,
    team,
    weapon: wished && { name: wished.name, refinement: wished.refinement },
    fight,
    known,
    isSearched,
  })
  const { searched } = played
  const rotations = otherRotations(team.rotation, played)
  const [free, withWeapon] = [played.free, played.onWeapon].map((best) =>
    best.map(({ dps }) => dps)
  )
  return {
    members: team.members.map((m) => m.character),
    free,
    ...(wished && { weapon: wished, withWeapon }),
    ...(searched.length && { searched }),
    ...(rotations.length && { rotations }),
  }
}
