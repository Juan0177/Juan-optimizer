import { namesOf } from '../../seo/characterNames'
import type { Player } from '../../seo/markup'
import { memberCard, rotationTurns, tile, tilesOfSets } from '../../seo/markup'
import type { PageCharacter, PageData } from '../../seo/pageData'
import { fmtInt, legendIn, setsText } from '../../seo/words'
import { drawn, el } from './dom'
import type { Energy, Member, ShownTeam } from './result'
import type { Words } from './words'

/** The Energy Recharge everyone has (%) */
const LEAST = 100
const GEAR_SIZE = 44

/** By member: how the page shows them, where it knows them */
type Looks = readonly (PageCharacter | undefined)[]

/** A calculated team as the site's page about it would show it. `addressOf` a file of the site */
export function createTeamView(
  { weapons, sets }: PageData,
  words: Words,
  addressOf: (path: string) => string
) {
  const { live } = words
  const weaponNamed = new Map(
    Object.values(weapons)
      .flat()
      .map((weapon) => [weapon.name, weapon])
  )
  const picture = (
    known: { icon: string; rarity: number } | undefined,
    size: number,
    gear?: string
  ) =>
    known ? tile({ ...known, icon: addressOf(known.icon), gear }, size) : ''
  const pictureOfSet = (name: string) => {
    const { icon = '', rarity = 5 } = sets[name] ?? {}
    return { icon: addressOf(icon), rarity }
  }

  const needText = ({ needs = LEAST }: Energy) =>
    typeof needs === 'number' ? words.percent(Math.max(LEAST, needs)) : needs

  function cardOf(
    { character, constellation, weapon, sets: worn, ...member }: Member,
    look: Looks[number],
    showsEnergy: boolean
  ) {
    const { stats, energyRecharge } = member
    const numberOf = (key: string, write: (n: number) => string = fmtInt) =>
      [words.stat(key), write(stats[key] ?? 0)] as const
    return memberCard({
      element: look?.element ?? '',
      to: look && addressOf(look.page),
      art: look?.art
        ? `<img class="art" src="${addressOf(look.art)}" alt="" width="400" height="500" />`
        : '',
      name: look?.own ?? look?.name ?? character,
      constellation: words.constellation(constellation),
      ...(showsEnergy
        ? { figure: needText(energyRecharge) }
        : {
            figure: fmtInt(member.dps),
            unit: 'DPS',
            aside: words.percent(member.sharePercent),
            share: member.sharePercent,
          }),
      weapon: {
        picture: picture(
          weaponNamed.get(weapon.name),
          GEAR_SIZE,
          `${weapon.name} R${weapon.refinement}`
        ),
        name: words.weapon(weapon.name),
        refinement: words.refinement(weapon.refinement),
      },
      ...(worn && {
        sets: {
          picture: tilesOfSets(setsText(worn), GEAR_SIZE, pictureOfSet),
          name: words.sets(worn),
        },
      }),
      mains: [member.sands, member.goblet, member.circlet].map((main) =>
        main ? words.shortStat(main) : ''
      ),
      numbers: [
        numberOf('hp'),
        numberOf('atk'),
        numberOf('eleMas'),
        numberOf('critRate_', words.percent),
        numberOf('critDMG_', words.percent),
        [
          live.energy,
          words.energy(
            showsEnergy ? { has: energyRecharge.has } : energyRecharge
          ),
        ],
      ],
    })
  }

  return {
    /** Everyone's part, and what they wear. `showsEnergy`: by the Energy Recharge they need */
    cardsView: ({ members }: ShownTeam, looks: Looks, showsEnergy: boolean) =>
      drawn(
        `<ul class="cards builds">${members.map((member, i) => cardOf(member, looks[i], showsEnergy)).join('\n')}</ul>`
      ),

    rotationView(
      { members, rotation, opener, source }: ShownTeam,
      looks: Looks
    ) {
      const players = members.map(({ character }, i): Player => {
        const look = looks[i]
        return {
          name: look?.own ?? look?.short ?? look?.name ?? character,
          also: [character, ...(look ? namesOf(look) : [])],
          element: look?.element ?? '',
          face: picture(look, 36),
        }
      })
      /** To read, and as text to copy */
      const both = (text: string) => {
        const turns = rotationTurns(text, players)
        return [turns && drawn(turns), el('pre', {}, el('code', {}, text))]
      }
      return [
        el('h2', {}, live.rotation),
        ...both(rotation),
        ...(opener ? [el('p', {}, live.firstTime), ...both(opener)] : []),
        el(
          'p',
          { className: 'note' },
          legendIn(words.legend, rotation, opener)
        ),
        source.length > 0 && el('p', { className: 'note' }, ...source),
      ]
    },
  }
}
