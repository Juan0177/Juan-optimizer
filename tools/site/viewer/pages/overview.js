import { bar, legend, ranking, split } from './charts.js'
import { allErrors, feedback, game, usageOf } from './data.js'
import { isOpenError } from './errorStates.js'
import { errorRow } from './errors.js'
import { isOpenMessage, messageRow } from './feedback.js'
import { mostRead } from './guides.js'
import { insightsOf } from './insights.js'
import { GUIDE_METRICS, metricCard, tiles } from './metrics.js'
import {
  card,
  choicesFrom,
  el,
  fill,
  icon,
  keepChoices,
  nothing,
  number,
  percent,
  SITES,
  segmented,
  select,
  sourceName,
  waiting,
} from './parts.js'

/** How runs end, in the order of their bar */
export const ENDS = [
  { end: 'done', name: 'Finished', color: 'var(--series-1)' },
  { end: 'stopped', name: 'Stopped by hand', color: 'var(--quiet-1)' },
  { end: 'open', name: 'Page left meanwhile', color: 'var(--quiet-2)' },
  { end: 'failed', name: 'Failed', color: 'var(--bad)' },
]
export const endsOf = (run) =>
  split(
    ENDS.map(({ end, name, color }) => ({ name, color, value: run[end] })),
    run.label
  )

export const insightList = (insights) =>
  el(
    'ul.insights',
    {},
    insights.map(({ icon: name, tone, title, text, href }) =>
      el(
        'li',
        {},
        el(
          'a',
          { href },
          el(
            'span.tile-icon',
            { class: tone && `tone-${tone}` },
            icon(name, 16)
          ),
          el('span', {}, el('b', {}, title), el('small', {}, text))
        )
      )
    )
  )

const DEFAULTS = { days: '7', site: 'all' }
/** Rows of each list: the rest is on its page */
const LISTED = 4

export function openOverview(root) {
  let choices = choicesFrom(DEFAULTS)
  let facts
  const controls = el('div.filters.at-end')
  const figures = el('div')
  const inboxes = el('div.cards')
  const parts = el('div.cards')
  fill(
    root,
    el('div.page-head', {}, el('h1', {}, 'Overview'), controls),
    el('div.stack', {}, figures, inboxes, parts)
  )
  const messages = el('div')
  const errors = el('div')
  const insights = el('div')
  fill(inboxes, messages, errors, insights)
  fill(figures, waiting('tiles', [150, 150, 150, 150, 150, 150]))
  for (const list of [messages, errors, insights])
    fill(list, waiting('', [460]))

  const listCard = ({ title, items, news, link, row, none }) =>
    card(
      { title, note: news > 0 && `${news} new`, link, look: 'items' },
      items.length
        ? items.slice(0, LISTED).map(row)
        : nothing('done', none, 'You are up to date.')
    )
  const drawMessages = ({ items }) => {
    const open = items.filter(isOpenMessage)
    const isNew = (x) => x.status === 'new'
    fill(
      messages,
      listCard({
        title: 'Feedback',
        items: open.toSorted((a, b) => isNew(b) - isNew(a)),
        news: open.filter(isNew).length,
        link: [`All ${open.length} open`, '/feedback'],
        none: 'No open feedback',
        row: (item) =>
          el(
            'a.row',
            { href: `/feedback?id=${item.id}`, class: isNew(item) && 'new' },
            messageRow(item, facts)
          ),
      })
    )
  }
  const drawErrors = ({ errors: all }) => {
    const open = all.filter(isOpenError)
    const isNew = (x) => x.status !== 'seen'
    fill(
      errors,
      listCard({
        title: 'Errors',
        items: open.toSorted(
          (a, b) => isNew(b) - isNew(a) || b.visits - a.visits
        ),
        news: open.filter(isNew).length,
        link: [`All ${open.length} open`, '/errors'],
        none: 'No open errors',
        row: (item) =>
          el(
            'a.row',
            { href: `/errors?id=${item.key}`, class: isNew(item) && 'new' },
            errorRow(item)
          ),
      })
    )
  }

  const usageLink = (more) =>
    `/usage?${new URLSearchParams({ ...choices, ...more })}`
  const drawUsage = ({ numbers }) => {
    if (!numbers.headline.visits) {
      fill(figures, nothing('usage', 'No visits in these days yet'))
      fill(insights)
      return fill(parts)
    }
    fill(figures, tiles(numbers, { linkOf: (chart) => usageLink({ chart }) }))
    const found = insightsOf(numbers)
    fill(
      insights,
      card(
        { title: 'Worth knowing', look: 'items' },
        found.length
          ? insightList(found.slice(0, 5))
          : nothing('trend', 'Nothing stands out')
      )
    )
    const runs = numbers.runs
      .filter((run) => run.started)
      .sort((a, b) => b.started - a.started)
    fill(
      parts,
      el(
        'div.two',
        {},
        metricCard(numbers, 'visits', Number(choices.days), {
          link: ['All figures', usageLink({})],
        })
      ),
      card(
        {
          title: 'Most opened pages',
          link: ['All pages', usageLink({ tab: 'pages' })],
        },
        el(
          'div.bars',
          {},
          numbers.pages
            .slice(0, 7)
            .map(({ label, share }) =>
              el('div', {}, el('span', {}, label), bar(share))
            )
        )
      ),
      el(
        'div.two',
        {},
        card(
          {
            title: 'How runs end',
            link: ['All about runs', usageLink({ tab: 'runs' })],
          },
          runs.length
            ? [
                el(
                  'div.ends',
                  {},
                  runs.map((run) =>
                    el(
                      'div',
                      {},
                      el('span', {}, run.label),
                      endsOf(run),
                      el('span.num', {}, number(run.started)),
                      el(
                        'small',
                        {},
                        run.failed
                          ? `${percent(run.failed / run.started)} failed`
                          : ''
                      )
                    )
                  )
                ),
                legend(ENDS),
              ]
            : nothing('run', 'No runs yet')
        )
      ),
      card(
        {
          title: 'Where they come from',
          link: ['All about visitors', usageLink({ tab: 'visitors' })],
        },
        ranking(
          numbers.facts.source
            .slice(0, 7)
            .map((x) => ({ ...x, name: sourceName(x.name) }))
        )
      ),
      guidesOf(numbers)
    )
  }
  function guidesOf({ guides }) {
    if (!guides.headline?.visits || !facts) return []
    const link = ['All about the guides', usageLink({ tab: 'guides' })]
    return [
      el(
        'div.two',
        {},
        metricCard(guides, 'visits', Number(choices.days), {
          ...{ metrics: GUIDE_METRICS, label: 'Visits to the guides', link },
        })
      ),
      mostRead(guides, facts),
    ]
  }

  let endUsage = () => {}
  const choose = (more) => {
    choices = { ...choices, ...more }
    keepChoices(choices, DEFAULTS)
    fill(
      controls,
      segmented(
        'Period',
        [
          ['7', '7 days'],
          ['30', '30 days'],
          ['90', '90 days'],
        ],
        choices.days,
        (days) => choose({ days })
      ),
      select(
        'Site',
        [['all', 'Both sites'], ...Object.entries(SITES)],
        choices.site,
        (site) => choose({ site })
      )
    )
    endUsage()
    endUsage = usageOf(choices).follow(drawUsage)
  }
  choose({})
  const ends = [allErrors.follow(drawErrors)]
  let isClosed = false
  void game.then((found) => {
    facts = found
    if (isClosed) return
    // (the guides have names now)
    choose({})
    ends.push(feedback.follow(drawMessages))
  })
  return () => {
    isClosed = true
    endUsage()
    for (const end of ends) end()
  }
}
