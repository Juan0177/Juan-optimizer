// The guides, the site's static pages (apps/frontend/seo): who comes to them and from where, which are
// read, and what those do in the app who go on to it
import { bar, compared, rankingCard, sortable } from './charts.js'
import { GUIDE_METRICS, metricCard, tiles } from './metrics.js'
import {
  art,
  card,
  counted,
  duration,
  el,
  few,
  icon,
  namedCountries,
  namedLanguages,
  nothing,
  number,
  percent,
  sourceName,
} from './parts.js'

const PAGES = {
  guides: 'All guides',
  teams: 'All teams',
  'genshin-dps-ranking': 'DPS ranking',
  'genshin-weapons': 'Weapons',
  'genshin-artifact-sets': 'Artifact sets',
  'genshin-energy-recharge': 'Energy Recharge',
  'genshin-dps-calculator': 'DPS calculator',
  'import-spec': 'Team link format',
  ...{ mcp: 'MCP', faq: 'FAQ', privacy: 'Privacy', terms: 'Terms' },
}

/** A team's page is called by its members' addresses in a row */
function membersOf(team, guides) {
  const words = team.split('-')
  const members = []
  while (words.length) {
    const count = words.findLastIndex(
      (_, i) => words.slice(0, i + 1).join('-') in guides
    )
    if (count < 0) return []
    members.push(guides[words.splice(0, count + 1).join('-')])
  }
  return members
}
/** What the guide at an address is called, and the characters it is about. `facts`: of /api/game */
export function guideOf(path, { guides, characters }) {
  const team = path.startsWith('teams/') && path.slice('teams/'.length)
  const who =
    (guides[path] && [guides[path]]) || (team && membersOf(team, guides)) || []
  const names = who.map((key) => characters[key].name).join(', ')
  return { who, name: PAGES[path] ?? (names || path) }
}
/** Their pictures, or the one of a page about all */
const pictureOf = ({ who }, facts, size) =>
  who.length
    ? who.map((key) =>
        art('character', key, { ...facts.characters[key], size })
      )
    : el('span.art.none', { style: { '--size': `${size}px` } }, icon('page'))

const share = (n, whole) => (whole ? n / whole : 0)
const column = (name, key, show) => ({
  name,
  of: (x) => x[key],
  show: (x) => show(x[key]),
})
/** A count, and its part of all of them: the bars are on the scale of the longest */
const counts = (name, key, rows) => {
  const all = rows.reduce((sum, x) => sum + x[key], 0)
  const most = Math.max(...rows.map((x) => x[key]))
  return [
    column(name, key, number),
    {
      ...{ name: 'Of all', isWide: true, of: (x) => x[key] },
      show: (x) => bar(share(x[key], most), percent(share(x[key], all))),
    },
  ]
}

const pagesPart = ({ pages, calculated }, facts) => {
  const rows = pages.map((x) => ({ ...x, page: guideOf(x.name, facts) }))
  return card(
    { title: 'Pages' },
    sortable(
      [
        {
          ...{ name: 'Page', isText: true, of: ({ page }) => page.name },
          show: ({ page }) =>
            el('span.who', {}, pictureOf(page, facts, 28), page.name),
        },
        ...counts('Views', 'views', rows),
        column('Visits began here', 'entries', number),
        column('From a search', 'searched', number),
        column('Left at once', 'left', percent),
        column('Time', 'seconds', duration),
        column('On to the app', 'toApp', percent),
      ],
      rows,
      { by: 1, most: 25 }
    ),
    calculated > 0 &&
      el(
        'p.note.after',
        {},
        `The DPS calculator gave ${counted(calculated, 'answer')}.`
      )
  )
}

const sourcesPart = ({ sources }) =>
  card(
    { title: 'Where they come from', look: 'two' },
    sortable(
      [
        {
          ...{ name: 'From', isText: true },
          of: (x) => sourceName(x.name),
          show: (x) => sourceName(x.name),
        },
        ...counts('Visits', 'visits', sources),
        column('Pages a visit', 'pages', few),
        column('Left at once', 'left', percent),
        column('Time a visit', 'seconds', duration),
        column('On to the app', 'toApp', percent),
      ],
      sources,
      { by: 1, most: 8 }
    )
  )

/** (of no visits there is none) */
const shareOf = ({ visits }, share) => (visits ? percent(share) : '–')
const inAppPart = ({ fromGuides, headline }) =>
  card(
    { title: 'In the app' },
    compared(
      [
        ['From a guide', fromGuides],
        ['All visits', headline],
      ],
      [
        ['Visits', (x) => number(x.visits)],
        ['New to it', (x) => shareOf(x, x.newcomers / x.visits)],
        ['Usual visit', (x) => duration(x.seconds)],
        ['Ran something', (x) => shareOf(x, x.ran)],
      ]
    )
  )

export function guidesPart(numbers, choices, choose, facts) {
  const { guides } = numbers
  if (!guides.headline?.visits)
    return card(
      {},
      nothing('guide', guides.error ?? 'No visits to the guides in this choice')
    )
  const { days, missing } = guides
  return [
    tiles(guides, {
      ...{ metrics: GUIDE_METRICS, chosen: choices.chart },
      choose: (chart) => choose({ chart }),
    }),
    metricCard(guides, choices.chart, Number(choices.days) || days.length, {
      metrics: GUIDE_METRICS,
    }),
    el('div.cards', {}, sourcesPart(guides), inAppPart(numbers)),
    pagesPart(guides, facts),
    el(
      'div.cards',
      {},
      rankingCard('Countries', namedCountries(guides.countries)),
      rankingCard("Their browser's language", namedLanguages(guides.languages)),
      el(
        'div.stack',
        {},
        rankingCard('Who they are', guides.people),
        rankingCard('Devices', guides.devices),
        missing.length > 0 &&
          rankingCard(
            'Asked for, but not there',
            missing.map(({ name, visits }) => ({
              name: name ? `/${name}` : 'Others',
              visits,
            })),
            5
          )
      )
    ),
  ]
}

/** The Overview's */
export const mostRead = ({ pages }, facts, link) =>
  rankingCard(
    { title: 'Most read guides', link },
    pages.slice(0, 7).map(({ name, views }) => {
      const page = guideOf(name, facts)
      return {
        ...{ name: page.name, visits: views },
        picture: el('span.who', {}, pictureOf(page, facts, 20)),
      }
    })
  )
