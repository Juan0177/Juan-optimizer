import {
  bar,
  chart,
  columnsOf,
  KNOWN,
  legend,
  NEW,
  padded,
  ranking,
  sortable,
  split,
  topOf,
} from './charts.js'
import { usageOf } from './data.js'
import { insightsOf, isFeatures, pathOf } from './insights.js'
import { isMetric, metricCard, tiles } from './metrics.js'
import { ENDS, endsOf, insightList } from './overview.js'
import {
  card,
  chip,
  choicesFrom,
  clockOf,
  counted,
  dayName,
  duration,
  el,
  fill,
  flagOf,
  icon,
  keepChoices,
  languageName,
  nothing,
  number,
  percent,
  regionName,
  SITES,
  segmented,
  select,
  waiting,
} from './parts.js'

const DEFAULTS = {
  ...{ tab: 'visits', days: '30', site: 'all', chart: 'visits' },
  ...{ visitors: 'all', device: 'all', lang: 'all' },
  /** The last hours, in place of `days` */
  hours: '',
}
const PERIODS = [
  ['0.5h', '30 min'],
  ['1h', '1 h'],
  ['3h', '3 h'],
  ['12h', '12 h'],
  ['24h', '24 h'],
  ['7', '7 days'],
  ['30', '30 days'],
  ['90', '90 days'],
  ['0', 'All'],
]
const periodOf = ({ days, hours }) => (hours ? `${hours}h` : days)
const choiceOf = (period) =>
  period.endsWith('h')
    ? { days: DEFAULTS.days, hours: period.slice(0, -1) }
    : { days: period, hours: '' }

const share = (n, whole) => (whole ? n / whole : 0)

function visits(numbers, choices, choose) {
  const { days, path, problems, headline } = numbers
  const steps = pathOf(path)
  const broke = problems.filter((x) => x.visits)
  const errorsAt = new URLSearchParams({
    days:
      (choices.hours && '7') || (choices.days === '0' ? '90' : choices.days),
    site: choices.site,
  })
  return [
    tiles(numbers, {
      chosen: choices.chart,
      choose: (chart) => choose({ chart }),
    }),
    metricCard(numbers, choices.chart, Number(choices.days) || days.length),
    el(
      'div.cards',
      {},
      card(
        {
          title: 'The first visit',
          note: `${number(path.back)} came back another day`,
        },
        el(
          'ol.path',
          {},
          steps.map(({ label, count }, i) =>
            el(
              'li',
              {},
              el('span', {}, label),
              bar(share(count, path.visits)),
              el('span.num', {}, number(count)),
              el(
                'small',
                {},
                i > 0 &&
                  steps[i - 1].count > count &&
                  `−${number(steps[i - 1].count - count)}`
              )
            )
          )
        )
      ),
      card(
        { title: 'What broke', link: ['Each error', `/errors?${errorsAt}`] },
        broke.length
          ? el(
              'div.bars.kinds-broke',
              {},
              broke.map((x) =>
                el(
                  'div',
                  {},
                  el('span', {}, x.label),
                  bar(
                    share(x.visits, Math.max(...broke.map((y) => y.visits))),
                    counted(x.visits, 'visit'),
                    'var(--bad)'
                  )
                )
              ),
              el(
                'p.note',
                {},
                `${percent(headline.broke)} of the visits crashed, froze or never started.`
              )
            )
          : nothing('done', 'Nothing broke')
      ),
      card(
        { title: 'Worth knowing', look: 'items' },
        insightList(insightsOf(numbers).slice(0, 6))
      )
    ),
  ]
}

function pages({ pages, headline }) {
  const all = pages.reduce((sum, x) => sum + x.seconds, 0)
  const opened = pages.filter((x) => x.visits)
  const none = pages.filter((x) => !x.visits)
  return [
    card(
      {
        title: 'Pages',
        note: `Opened in how many of the ${counted(headline.visits, 'visit')}, and the time in use there`,
      },
      sortable(
        [
          {
            name: 'Page',
            isText: true,
            of: (x) => x.label,
            show: (x) => x.label,
          },
          {
            name: 'Visits',
            of: (x) => x.visits,
            show: (x) => number(x.visits),
          },
          {
            ...{ name: 'Of all visits', isWide: true },
            ...{ of: (x) => x.share, show: (x) => bar(x.share) },
          },
          {
            name: 'Opened',
            of: (x) => x.times,
            show: (x) => `${number(x.times)}×`,
          },
          {
            name: 'Time in a visit',
            of: (x) => x.seconds / x.visits,
            show: (x) => duration(x.seconds / x.visits),
          },
          {
            ...{ name: 'Of all time', isWide: true },
            of: (x) => x.seconds,
            show: (x) => bar(share(x.seconds, all)),
          },
        ],
        opened,
        { by: 1 }
      ),
      none.length > 0 &&
        el(
          'p.note.after',
          {},
          `Nobody opened: ${none.map((x) => x.label).join(', ')}`
        )
    ),
  ]
}

const RUNS = { title: 'Runs', each: 'Run', of: 'Visits', none: 'Nobody ran' }
/** Why a tool gave nothing, where that was the program's fault (names.json) */
const BROKE = 'Broke'
const TOOLS = {
  ...{ title: 'Tools', each: 'Tool', of: 'Sittings', none: 'Not used' },
}
function runsCard({ runs, isAll, seen }, said) {
  const used = runs.filter((run) => run.started)
  const none = runs.filter((run) => !run.started)
  const part = (end, name) => ({
    name,
    of: (x) => share(x[end], x.started),
    show: (x) => percent(share(x[end], x.started)),
  })
  return card(
    {
      title: said.title,
      note: `How they end and how long they take${isAll ? `; the times since ${dayName(seen)}` : ''}`,
    },
    el('div.over', {}, legend(ENDS)),
    sortable(
      [
        {
          name: said.each,
          isText: true,
          of: (x) => x.label,
          show: (x) => x.label,
        },
        {
          name: said.of,
          of: (x) => x.visits,
          show: (x) => number(x.visits),
        },
        {
          name: 'Started',
          of: (x) => x.started,
          show: (x) => number(x.started),
        },
        {
          ...{ name: 'How they end', isWide: true },
          of: (x) => share(x.done, x.started),
          show: endsOf,
        },
        part('done', 'Finished'),
        part('stopped', 'Stopped'),
        {
          ...part('failed', 'Failed'),
          show: (x) => {
            const failed = share(x.failed, x.started)
            const text = percent(failed)
            return failed > 0.05 ? el('b.bad', {}, text) : text
          },
        },
        {
          name: 'Usual time',
          of: (x) => x.usual,
          show: (x) => duration(x.usual),
        },
        {
          name: 'Slowest 10%',
          of: (x) => x.slow,
          show: (x) =>
            x.slow === undefined ? '–' : `over ${duration(x.slow)}`,
        },
      ],
      used,
      { by: 2 }
    ),
    none.length > 0 &&
      el(
        'p.note.after',
        {},
        `${said.none}: ${none.map((x) => x.label).join(', ')}`
      )
  )
}
function runs(numbers) {
  const failed = numbers.runs
    .filter((run) => run.failed)
    .sort((a, b) => b.failed - a.failed)
  if (!numbers.runs.some((run) => run.started))
    return [card({}, nothing('run', 'No runs in this time'))]
  return [
    runsCard(numbers, RUNS),
    failed.length > 0 &&
      el(
        'div.cards',
        {},
        failed.map((run) =>
          card(
            {
              title: run.label,
              note: `${counted(run.failed, 'run')} failed`,
            },
            ranking(
              run.whys.map(({ label, times }) => ({
                name: label,
                visits: times,
              }))
            )
          )
        )
      ),
  ]
}

const GROUP_ICONS = {
  ...{ Data: 'data', Teams: 'team', 'Team page': 'page' },
  ...{ 'Google Drive sync': 'cloud', 'Google Drive sync: problems': 'load' },
  ...{ Rotations: 'rejection', KQM: 'trend', 'Team optimize': 'timer' },
  ...{ 'Share pictures': 'image', Site: 'language' },
}
/** The short links to teams: how many there are, and in how many visits one was opened */
function linksPart({ links, pages }) {
  const { error, sites = [], made } = links
  const opened = pages.find((x) => x.name === 'team-short-link')
  const line = (name, x) =>
    el(
      'tr',
      {},
      el('td.text', {}, name),
      el('td', {}, number(x.links)),
      made !== undefined && el('td', {}, number(x.made))
    )
  return card(
    { title: 'Short team links', icon: 'team' },
    links.links === undefined
      ? el('p.note', {}, `Not known: ${error}`)
      : el(
          'table.numbers',
          {},
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th'),
              el('th', {}, 'There are'),
              made !== undefined && el('th', {}, 'Made in this time')
            )
          ),
          el(
            'tbody',
            {},
            sites.map((x) => line(SITES[x.site] ?? 'Elsewhere', x)),
            sites.length !== 1 && line('All', links)
          )
        ),
    el(
      'p.note.after',
      {},
      `Opened in ${counted(opened.visits, 'visit')}, counted since v2.6.3`
    )
  )
}

function features(numbers) {
  const { uses, headline } = numbers
  const most = Math.max(
    ...uses.flatMap((x) => x.uses).map((x) => x.share),
    0.01
  )
  const unused = uses
    .filter(isFeatures)
    .map(({ group, uses }) => ({
      group,
      names: uses.filter((x) => !x.visits).map((x) => x.label),
    }))
    .filter(({ names }) => names.length)
  const row = (x) =>
    el(
      'div',
      { title: `${counted(x.visits, 'visit')}, ${number(x.times)} times` },
      el('span', {}, x.label),
      bar(x.share / most, percent(x.share))
    )
  return [
    el(
      'p.note.lead',
      {},
      `In how many of the ${counted(headline.visits, 'visit')} each was used, or its window opened. All bars are on one scale.`
    ),
    el(
      'div.columns',
      {},
      uses.map(({ group, uses }) => {
        const used = uses.filter((x) => x.visits)
        return (
          used.length > 0 &&
          card(
            { title: group, icon: GROUP_ICONS[group] },
            el('div.bars', {}, used.map(row))
          )
        )
      }),
      linksPart(numbers),
      unused.length > 0 &&
        card(
          { title: 'Nobody used', look: 'unused' },
          unused.map(({ group, names }) =>
            el('p', {}, el('b', {}, group), names.join(', '))
          )
        )
    ),
  ]
}

/** How visits on each kind of device compare */
function devicesPart({ devices }) {
  const its = devices.filter((x) => x.visits)
  const line = (name, show) =>
    el(
      'tr',
      {},
      el('td.text', {}, name),
      its.map((x) => el('td', {}, show(x)))
    )
  const names = { phone: 'phone', tablet: 'tablet', desktop: 'desktop' }
  return card(
    { title: 'Devices compared' },
    el(
      'table.numbers.compared',
      {},
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          el('th'),
          its.map((x) => el('th', {}, icon(names[x.name], 18), x.label))
        )
      ),
      el(
        'tbody',
        {},
        line('Visits', (x) => number(x.visits)),
        line('Of all', (x) => percent(x.share)),
        line('Usual visit', (x) => duration(x.seconds)),
        line('Ran something', (x) => percent(x.ran)),
        line('Broke', (x) => percent(x.broke))
      )
    )
  )
}

const SEEN = [
  { of: 'inOwn', name: 'Their own language', color: 'var(--series-1)' },
  { of: 'inEnglish', name: 'English', color: 'var(--series-2)' },
  { of: 'inOther', name: 'Another', color: 'var(--quiet-1)' },
]
const languageOf = ({ name }) => (name ? languageName(name) : 'Not told')
const languagesPart = ({ languages }) =>
  card(
    {
      title: 'Languages',
      note: 'What their browser is in, and what they see the site in',
      look: 'two',
    },
    el('div.over', {}, legend(SEEN)),
    sortable(
      [
        {
          ...{ name: 'Their browser', isText: true, of: languageOf },
          show: (x) => [
            languageOf(x),
            !x.isOnSite && x.name && chip('Not on the site', { look: 'warn' }),
          ],
        },
        { name: 'Visits', of: (x) => x.visits, show: (x) => number(x.visits) },
        {
          ...{ name: 'They see', isWide: true },
          of: (x) => share(x.inOwn, x.visits),
          show: (x) =>
            split(
              SEEN.map(({ of, ...more }) => ({ ...more, value: x[of] })),
              languageOf(x)
            ),
        },
        {
          name: 'In their own',
          of: (x) => share(x.inOwn, x.visits),
          show: (x) => percent(share(x.inOwn, x.visits)),
        },
        {
          name: 'Browser translates',
          of: (x) => x.translated,
          show: (x) => x.translated || '–',
        },
      ],
      languages,
      { by: 1, most: 14 }
    )
  )

/** `Chrome 159` and `Chrome 158` as one */
function families(list) {
  const groups = Map.groupBy(list, ({ name }) => name.replace(/ [\d.]+$/, ''))
  return [...groups]
    .map(([name, its]) => ({
      name,
      visits: its.reduce((sum, x) => sum + x.visits, 0),
    }))
    .sort((a, b) => b.visits - a.visits)
}
const folded = (title, ...content) =>
  el(
    'details.folded.after',
    {},
    el('summary', {}, icon('expand', 16), title),
    content
  )
const sourceName = (name) =>
  ({ '': 'No link', 'same day': 'Came back the same day' })[name] ?? name

/** What the newcomers from each site do in their first visit */
function newcomersPart({ newcomersFrom: sources }) {
  const step = (name, key) => ({
    name,
    of: (x) => share(x[key], x.visits),
    show: (x) => [
      number(x[key]),
      el('small', {}, ` ${percent(share(x[key], x.visits))}`),
    ],
  })
  return card(
    { title: 'The first visit, by where it came from' },
    sources.length
      ? sortable(
          [
            {
              ...{ name: 'From', isText: true },
              of: (x) => sourceName(x.name),
              show: (x) => sourceName(x.name),
            },
            {
              name: 'Newcomers',
              of: (x) => x.visits,
              show: (x) => number(x.visits),
            },
            step('Left within 10 s', 'left'),
            step('Added data', 'data'),
            step('Made or opened a team', 'team'),
            step('Ran something', 'run'),
          ],
          sources,
          { by: 1, most: 10 }
        )
      : nothing('newcomer', 'No newcomers', 'Nobody came for the first time.')
  )
}
function visitorsPart(numbers) {
  const { facts } = numbers
  const list = (title, found, most = 10) =>
    card(
      { title },
      ranking(found.slice(0, most)),
      found.length > most &&
        folded(
          `${found.length - most} more`,
          ranking(found.slice(most), found[0].visits)
        )
    )
  const named = (fact, nameOf) =>
    facts[fact].map((x) => ({ ...x, name: nameOf(x.name) }))
  return [
    el(
      'div.cards',
      {},
      languagesPart(numbers),
      el(
        'div.stack',
        {},
        devicesPart(numbers),
        list('Where they come from', named('source', sourceName))
      )
    ),
    newcomersPart(numbers),
    el(
      'div.cards',
      {},
      list(
        'Countries',
        facts.country.map(({ name, visits }) => ({
          name: name ? regionName(name) : 'Not told',
          picture: el('span.flag', {}, flagOf(name)),
          visits,
        })),
        20
      ),
      el(
        'div.stack',
        {},
        card(
          { title: 'Browsers' },
          ranking(families(facts.browser)),
          folded('By version', ranking(facts.browser))
        ),
        list('Systems', facts.os)
      ),
      list(
        'Versions of the site',
        named('version', (x) => (x ? `v${x}` : 'Not told')),
        20
      )
    ),
  ]
}

const figure = (name, label, value, note) =>
  el(
    'div.tile',
    {},
    el('span.label', {}, icon(name, 16), label),
    el('span.value', {}, el('b', {}, value)),
    el('small', {}, note || ' ')
  )

/** A number of people a day: of few, half a person matters */
const few = (n) => (n < 10 ? n.toFixed(1).replace('.0', '') : number(n))

/** Who uses the MCP server, on their computers and in chats, and what for */
function mcpPart({ mcp, isAll }, choices) {
  const { days, step, headline, before, people, chats } = mcp
  const { runs: tools, seen, faults } = mcp
  const failed = tools.reduce((sum, x) => sum + x.failed, 0)
  const broke = tools
    .map(({ label, whys }) => ({
      name: label,
      visits: whys.find((why) => why.label === BROKE)?.times ?? 0,
    }))
    .filter((x) => x.visits)
    .sort((a, b) => b.visits - a.visits)
  const columnsFor = (list) =>
    step
      ? list.map((x) => ({ ...x, name: clockOf(x.at), mark: clockOf(x.at) }))
      : columnsOf(padded(list, Number(choices.days) || list.length))
  const plot = (title, of, color, list = days) => {
    const columns = columnsFor(list)
    const highest = Math.max(0, ...columns.map((x) => x[of] ?? 0))
    return card(
      { title },
      chart({
        ...{ label: title, columns, format: number, top: topOf(highest) },
        ...{ series: [{ name: title, color }], of: (x) => [x[of] ?? 0] },
      })
    )
  }
  const was = (then) =>
    then !== undefined && `${number(then)} in the time before`
  const errors = new URLSearchParams({ days: '30', site: 'mcp' })
  const kinds = [
    { ...NEW, visits: people.fresh },
    { ...KNOWN, visits: people.back },
    {
      ...{ name: 'Not known', color: 'var(--quiet-1)' },
      visits: people.untold,
    },
  ]
  const own = headline.visits
    ? [
        el(
          'div.tiles',
          {},
          !step &&
            figure(
              'person',
              'People a day',
              few(headline.perDay),
              'about; each once a day'
            ),
          figure(
            'usage',
            'Sittings',
            number(headline.visits),
            was(before?.visits)
          ),
          figure(
            'run',
            'Tools in a sitting',
            (headline.runs / headline.visits).toFixed(1),
            `${number(headline.runs)} in all`
          ),
          figure(
            'data',
            'With their own gear',
            percent(share(mcp.gear, headline.visits)),
            `${counted(mcp.gear, 'sitting')} with a UID or GOOD file`
          ),
          figure(
            'crash',
            'Gave nothing',
            percent(share(failed, headline.runs)),
            `${counted(faults, 'fault')} of the program`
          )
        ),
        el(
          'div.cards',
          {},
          step
            ? plot('Sittings', 'visits', 'var(--series-1)')
            : plot('People', 'visitors', 'var(--series-1)'),
          plot('Tools used', 'runs', 'var(--series-2)'),
          card(
            { title: 'New or back again' },
            split(
              kinds.map((x) => ({ ...x, value: x.visits })),
              step ? 'Sittings' : 'People, each once a day'
            ),
            el(
              'div.over.after',
              {},
              legend(
                kinds.map((x) => ({
                  ...x,
                  name: `${x.name} ${number(x.visits)}`,
                }))
              )
            ),
            people.untold > 0 &&
              el(
                'p.note',
                {},
                'Older versions tell neither, and a sandbox of an AI remembers nothing.'
              )
          ),
          card({ title: 'Tools in a sitting' }, ranking(mcp.sizes)),
          card({ title: 'Apps' }, ranking(mcp.apps)),
          card({ title: 'Where it runs' }, ranking(mcp.hosts))
        ),
        runsCard({ runs: tools, isAll, seen }, TOOLS),
        el(
          'div.cards',
          {},
          card({ title: 'Systems' }, ranking(mcp.systems)),
          card(
            { title: 'Versions' },
            ranking(mcp.versions.map((x) => ({ ...x, name: `v${x.name}` })))
          ),
          card(
            { title: 'Broke', link: ['Each error', `/errors?${errors}`] },
            broke.length ? ranking(broke) : nothing('done', 'Nothing broke')
          )
        ),
      ]
    : [card({}, nothing('usage', 'No sittings in this time yet'))]
  return [
    el('h2.part', {}, "On people's computers"),
    ...own,
    el('h2.part', {}, 'In ChatGPT, Claude and other chats'),
    ...(chats.answers
      ? [
          el(
            'div.tiles',
            {},
            figure(
              'feedback',
              'Answers',
              number(chats.answers),
              'of the connector'
            ),
            figure(
              'crash',
              'Gave nothing',
              percent(share(chats.failed, chats.answers)),
              `${number(chats.broke)} broke, the others were not possible as asked`
            )
          ),
          el(
            'div.cards',
            {},
            plot('Answers', 'answers', 'var(--series-1)', chats.days),
            card({ title: 'Chats' }, ranking(chats.apps)),
            card({ title: 'Asked for' }, ranking(chats.tools))
          ),
        ]
      : [
          card(
            {},
            nothing('feedback', chats.error ?? 'No answers in this time yet')
          ),
        ]),
  ]
}

/** What the last hours' numbers are of */
function hoursNote({ days, step, since }) {
  const known = since && new Date(since)
  const isToday = known?.toDateString() === new Date().toDateString()
  return el(
    'p.note',
    {},
    `Visits going on from ${clockOf(days[0].at)} to ${clockOf(days.at(-1).at + step * 60_000)}, each with all it did since it began.`,
    known &&
      ` Times are only known since ${clockOf(known)}${isToday ? '' : ` on ${dayName(known.toISOString().slice(0, 10))}`}.`
  )
}

const TABS = [
  ['visits', 'Visits', visits],
  ['pages', 'Pages', pages],
  ['runs', 'Runs', runs],
  ['features', 'Features', features],
  ['visitors', 'Visitors', visitorsPart],
  ['mcp', 'MCP', mcpPart],
]

export function openUsage(root) {
  let choices = choicesFrom(DEFAULTS)
  let numbers
  let end = () => {}
  if (!isMetric(choices.chart)) choices.chart = 'visits'
  const tabs = el('div')
  const controls = el('div.filters.on-own-line')
  const shown = el('div.stack')
  fill(
    root,
    el('div.page-head', {}, el('h1', {}, 'Usage'), tabs, controls),
    shown
  )

  const drawControls = () => {
    const isAll = !choices.hours && choices.days === '0'
    const only = isAll
      ? { disabled: true, title: 'Only known of the last 90 days' }
      : {}
    const pick = (label, name, options) =>
      select(
        label,
        options,
        isAll ? 'all' : choices[name],
        (value) => choose({ [name]: value }),
        only
      )
    /** What the MCP server's sessions have none of */
    const ofSite = () => [
      select(
        'Site',
        [['all', 'Both sites'], ...Object.entries(SITES)],
        choices.site,
        (site) => choose({ site })
      ),
      pick('Visitors', 'visitors', [
        ['all', 'All visitors'],
        ['new', 'New visitors'],
        ['known', 'Back again'],
      ]),
      pick('Device', 'device', [
        ['all', 'All devices'],
        ['desktop', 'Computers'],
        ['phone', 'Phones'],
        ['tablet', 'Tablets'],
      ]),
      pick("The browser's language", 'lang', [
        ['all', 'All languages'],
        ...[...new Set([...(numbers?.langs ?? []), choices.lang])]
          .filter((lang) => lang && lang !== 'all')
          .map((lang) => [lang, languageName(lang)])
          .sort((a, b) => a[1].localeCompare(b[1])),
      ]),
    ]
    fill(
      tabs,
      segmented(
        'What of it',
        TABS.map(([value, text]) => [value, text]),
        choices.tab,
        (tab) => choose({ tab }),
        'tabs'
      )
    )
    fill(
      controls,
      segmented('Period', PERIODS, periodOf(choices), (period) =>
        choose(choiceOf(period))
      ),
      ...(choices.tab === 'mcp' ? [] : ofSite())
    )
  }
  const draw = () => {
    if (!numbers) return
    const [, , parts] = TABS.find(([name]) => name === choices.tab) ?? TABS[0]
    fill(
      shown,
      numbers.step && hoursNote(numbers),
      choices.tab === 'mcp' || numbers.headline.visits
        ? parts(numbers, choices, choose)
        : card({}, nothing('usage', 'No visits in this choice yet'))
    )
  }
  function follow() {
    const { tab: _tab, chart: _chart, hours, ...asked } = choices
    end()
    shown.classList.add('waiting')
    end = usageOf({ ...asked, ...(hours && { hours }) }).follow((found) => {
      shown.classList.remove('waiting')
      numbers = found.numbers
      drawControls()
      draw()
    })
  }
  function choose(more) {
    choices = { ...choices, ...more }
    keepChoices(choices, DEFAULTS)
    drawControls()
    if ('tab' in more || 'chart' in more) draw()
    else follow()
  }
  drawControls()
  fill(
    shown,
    waiting('tiles', [150, 150, 150, 150, 150, 150]),
    waiting('', [360])
  )
  follow()
  return () => end()
}
