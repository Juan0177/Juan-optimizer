import type { MemberFacts, TeamFacts } from '../../seo/facts'
import type { PageCharacter } from '../../seo/pageData'
import type { Values } from '../../seo/texts'
import { fill, LINK } from '../../seo/texts'
import { fmtInt, legendIn } from '../../seo/words'
import { el } from './dom'
import type { Words } from './words'

type Mains = Partial<Pick<MemberFacts, 'sets' | 'sands' | 'goblet' | 'circlet'>>
/** `needs`: a text where no amount is enough */
interface Energy {
  has?: number
  needs?: number | string
}

/** What is shown of the answer of `simulate_team` or `search_rotations` */
export interface TeamAnswer {
  dps: number
  rotationSeconds: number
  damagePerRotation: number
  members: {
    character: string
    dps: number
    sharePercent: number
    energyRecharge: Energy
    statsOnCharacterScreen: Record<string, number>
  }[]
  team: {
    members: {
      character: string
      constellation: number
      weapon: { name: string; refinement: number }
      artifacts: Mains
    }[]
    rotation: string
    opener?: string
  }
  warnings: string[]
  /** Where a rotation that was not given is from */
  rotationSource?: { kind: string; name?: string; url?: string }
  rotationsTried?: number
  gainPercent?: number
}

/** A team and its numbers, calculated just now or one of the site's (seo/facts.ts) */
export interface ShownTeam
  extends Pick<
    TeamFacts,
    'dps' | 'damagePerRotation' | 'rotationSeconds' | 'rotation' | 'opener'
  > {
  members: (Pick<
    MemberFacts,
    'character' | 'constellation' | 'dps' | 'sharePercent' | 'weapon' | 'stats'
  > &
    Mains & { energyRecharge: Energy })[]
  /** Said below the rotation */
  source: (string | HTMLElement)[]
  warnings: string[]
}

type Member = ShownTeam['members'][number]

/** By member: how the site shows them, where it knows them */
type Looks = readonly (PageCharacter | undefined)[]

/** A text with its values, the words in `<0>` as a link where there is an address */
function linked(text: string, values: Values, url?: string) {
  const [before = '', , words = '', after = ''] = fill(text, values).split(LINK)
  return [before, url ? el('a', { href: url }, words) : words, after]
}

/** How a team is shown, in the words of the page */
export function createViews(words: Words) {
  const { live } = words

  /** ("Stellar Optimizer search", which found it, is our name in every language) */
  const from = (name: string, url?: string) =>
    linked(live.from, { name: name.replace(/ search$/, '') }, url)

  /** Where the rotation is from, unless the visitor wrote it */
  function sourceOf({
    rotationSource,
    rotationsTried,
    gainPercent = 0,
  }: TeamAnswer) {
    if (rotationsTried !== undefined) {
      const isMore = gainPercent >= 0.1
      return [
        fill(isMore ? live.triedMore : live.triedNone, {
          count: fmtInt(rotationsTried),
          more: words.percent(gainPercent),
        }),
      ]
    }
    if (!rotationSource) return []
    const { kind, name, url } = rotationSource
    if (kind !== 'curated' || !name) return [live.made]
    return from(name, url)
  }

  function answeredTeam(answer: TeamAnswer): ShownTeam {
    const { team, members } = answer
    return {
      ...answer,
      ...team,
      members: members.map(
        ({ statsOnCharacterScreen: stats, ...member }, i) => {
          const { constellation, weapon, artifacts } = team.members[i]!
          return { ...member, constellation, weapon, stats, ...artifacts }
        }
      ),
      source: sourceOf(answer),
    }
  }

  const readyTeam = ({ source, notes, ...team }: TeamFacts): ShownTeam => ({
    ...team,
    source: from(source.name, source.url),
    warnings: notes,
  })

  const energyText = ({ has, needs }: Energy) => {
    if (has === undefined) return ''
    if (typeof needs === 'number' && needs > 100)
      return fill(live.needs, {
        has: words.percent(has),
        needs: words.percent(needs),
      })
    return words.percent(has)
  }

  const weaponText = ({ weapon }: Member) =>
    `${words.weapon(weapon.name)} ${words.refinement(weapon.refinement)}`

  /** A member with their number, and what there is to say below */
  function memberLine(
    { character, constellation }: Member,
    look: Looks[number],
    value: HTMLElement,
    below: HTMLElement
  ) {
    const { name = character, own = name, icon, element } = look ?? {}
    return el(
      'li',
      { className: element ?? '' },
      el(
        'span',
        { className: `portrait g${look?.rarity ?? 5}` },
        icon ? el('img', { src: icon, alt: '', width: 40, height: 40 }) : ''
      ),
      el(
        'span',
        { className: 'who' },
        own,
        ' ',
        el('small', {}, words.constellation(constellation))
      ),
      value,
      below
    )
  }

  const wornText = (member: Member) =>
    [weaponText(member), member.sets && words.sets(member.sets)]
      .filter(Boolean)
      .join(', ')
  const needText = ({ needs = 100 }: Energy) =>
    typeof needs === 'number' ? words.percent(Math.max(100, needs)) : needs

  /** The Energy Recharge everyone needs */
  const energyView = (
    { dps, rotationSeconds, members }: ShownTeam,
    looks: Looks
  ) => [
    el('h2', {}, live.energyNeeded),
    el(
      'ul',
      { className: 'shares' },
      ...members.map((member, i) =>
        memberLine(
          member,
          looks[i],
          el(
            'span',
            { className: 'share need' },
            needText(member.energyRecharge)
          ),
          el('span', { className: 'worn' }, wornText(member))
        )
      )
    ),
    el(
      'p',
      { className: 'note' },
      fill(live.energyNote, { seconds: rotationSeconds, dps: fmtInt(dps) })
    ),
  ]

  /** The team's number and what everyone adds to it */
  function sharesView(
    { dps, damagePerRotation, rotationSeconds, members }: ShownTeam,
    looks: Looks
  ) {
    const most = Math.max(1, ...members.map(({ sharePercent }) => sharePercent))
    return [
      el('p', { className: 'dps' }, el('strong', {}, fmtInt(dps)), ' DPS'),
      el(
        'p',
        { className: 'note' },
        fill(live.against, {
          damage: fmtInt(damagePerRotation),
          seconds: rotationSeconds,
          enemy: words.enemy,
        })
      ),
      el(
        'ul',
        { className: 'shares' },
        ...members.map((member, i) => {
          const { dps: own, sharePercent } = member
          return memberLine(
            member,
            looks[i],
            el(
              'span',
              { className: 'share' },
              `${fmtInt(own)} `,
              el('small', {}, words.percent(sharePercent))
            ),
            el(
              'span',
              { className: 'track' },
              el('i', {
                style: `width:${((sharePercent / most) * 100).toFixed(1)}%`,
              })
            )
          )
        })
      ),
    ]
  }

  const warningsView = ({ warnings }: ShownTeam) =>
    warnings.length > 0 &&
    el(
      'ul',
      { className: 'warnings' },
      ...warnings.map((text) => el('li', {}, words.said(text)))
    )

  /** What it was calculated with */
  function detailsView(
    { members, rotation, opener, source }: ShownTeam,
    looks: Looks
  ) {
    return [
      el('h3', {}, live.builds),
      el(
        'table',
        {},
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            ...[live.character, live.weaponAndArtifacts, live.energy].map(
              (head) => el('th', {}, head)
            )
          )
        ),
        el(
          'tbody',
          {},
          ...members.map((member, i) => {
            const { stats, sets, sands, goblet, circlet } = member
            const { name = member.character, own = name } = looks[i] ?? {}
            return el(
              'tr',
              {},
              el('td', {}, own),
              el(
                'td',
                {},
                weaponText(member),
                sets && el('small', {}, words.sets(sets)),
                el(
                  'small',
                  {},
                  [sands, goblet, circlet]
                    .flatMap((main) => (main ? words.stat(main) : []))
                    .join(' / ')
                ),
                el(
                  'small',
                  {},
                  fill(live.statLine, {
                    hp: fmtInt(stats['hp'] ?? 0),
                    atk: fmtInt(stats['atk'] ?? 0),
                    em: fmtInt(stats['eleMas'] ?? 0),
                    rate: words.percent(stats['critRate_'] ?? 0),
                    dmg: words.percent(stats['critDMG_'] ?? 0),
                  })
                )
              ),
              el('td', {}, energyText(member.energyRecharge))
            )
          })
        )
      ),
      el('h3', {}, live.rotation),
      el('pre', {}, el('code', {}, rotation)),
      opener && el('p', {}, live.firstTime),
      opener && el('pre', {}, el('code', {}, opener)),
      source.length > 0 && el('p', {}, ...source),
      el('p', { className: 'note' }, legendIn(words.legend, rotation, opener)),
    ]
  }

  return {
    answeredTeam,
    readyTeam,
    energyView,
    sharesView,
    warningsView,
    detailsView,
  }
}
