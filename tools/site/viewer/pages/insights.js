// What stands out in the usage numbers, in words: the Overview's "Worth knowing". Only of what
// enough visits show.
import { counted, duration, languageName, number, percent } from './parts.js'

/** Fewer say nothing */
const ENOUGH = 20
const part = (n, whole) => (whole ? n / whole : 0)
const most = (list, of) =>
  list.reduce((a, b) => (a && of(a) >= of(b) ? a : b), undefined)

function runs({ runs }) {
  const often = runs.filter((run) => run.started >= ENOUGH)
  const found = []
  const failing = most(often, (run) => part(run.failed, run.started))
  if (failing && part(failing.failed, failing.started) >= 0.05)
    found.push({
      ...{ icon: 'errors', tone: 'bad', weight: 9 },
      title: `${percent(part(failing.failed, failing.started))} of the ${failing.label} runs fail`,
      text: `Mostly: ${failing.whys[0].label.toLowerCase()}`,
      href: '/usage?tab=runs',
    })
  const stopped = most(often, (run) => part(run.stopped, run.started))
  if (stopped && part(stopped.stopped, stopped.started) >= 0.15)
    found.push({
      ...{ icon: 'timer', tone: 'warn', weight: 8 },
      title: `${percent(part(stopped.stopped, stopped.started))} of the ${stopped.label} runs are stopped by hand`,
      text:
        stopped.usual === undefined
          ? `${number(stopped.stopped)} of ${number(stopped.started)}`
          : `Those that finish take ${duration(stopped.usual)}, the slowest tenth over ${duration(stopped.slow)}`,
      href: '/usage?tab=runs',
    })
  return found
}

function languages({ languages }) {
  const found = []
  const missing = most(
    languages.filter((x) => x.name && !x.isOnSite),
    (x) => x.visits
  )
  const all = languages.reduce((sum, x) => sum + x.visits, 0)
  if (missing?.visits >= 5)
    found.push({
      ...{ icon: 'language', weight: 5 },
      title: `${languageName(missing.name)} is the commonest language the site lacks`,
      text: `${counted(missing.visits, 'visit')}, ${percent(part(missing.visits, all))} of all`,
      href: '/usage?tab=visitors',
    })
  const english = most(
    languages.filter((x) => x.isOnSite && x.name !== 'en' && x.visits >= 10),
    (x) => part(x.inEnglish, x.visits)
  )
  if (english && part(english.inEnglish, english.visits) >= 0.3)
    found.push({
      ...{ icon: 'language', tone: 'warn', weight: 7 },
      title: `${percent(part(english.inEnglish, english.visits))} of the ${languageName(english.name)} visits see the site in English`,
      text: `${number(english.inEnglish)} of ${number(english.visits)}, though the site has it`,
      href: '/usage?tab=visitors',
    })
  return found
}

function devices({ devices }) {
  const of = (name) => devices.find((x) => x.name === name)
  const [phone, desktop] = [of('phone'), of('desktop')]
  if (!(phone?.visits >= ENOUGH && desktop?.visits >= ENOUGH)) return []
  if (phone.ran > desktop.ran * 0.75) return []
  return [
    {
      ...{ icon: 'phone', tone: 'warn', weight: 6 },
      title: `On phones only ${percent(phone.ran)} run something`,
      text: `${percent(desktop.ran)} on computers; phones are ${percent(phone.share)} of the visits`,
      href: '/usage?tab=visitors',
    },
  ]
}

/** Where newcomers go no further, and how many of them */
export const pathOf = ({ visits, left, data, team, run }) => [
  { label: 'Came for the first time', count: visits },
  { label: 'Stayed over 10 seconds', count: visits - left },
  { label: 'Added data', count: data },
  { label: 'Made or opened a team', count: team },
  { label: 'Ran something', count: run },
]
function newcomers({ path }) {
  if (path.visits < ENOUGH) return []
  const steps = pathOf(path)
  const drops = steps.slice(1).map((step, i) => ({
    ...step,
    lost: steps[i].count - step.count,
    of: steps[i],
  }))
  const worst = most(drops, (x) => x.lost)
  return [
    {
      ...{ icon: 'newcomer', weight: 6 },
      title: `${percent(part(path.run, path.visits))} of the newcomers run something in their first visit`,
      text: `Most are lost before “${worst.label.toLowerCase()}”: ${number(worst.lost)} of ${number(worst.of.count)}`,
      href: '/usage',
    },
  ]
}

function pages({ pages }) {
  const all = pages.reduce((sum, x) => sum + x.seconds, 0)
  const longest = most(pages, (x) => x.seconds)
  if (!all || part(longest.seconds, all) < 0.25) return []
  return [
    {
      ...{ icon: 'page', weight: 3 },
      title: `${percent(part(longest.seconds, all))} of all time goes to ${longest.label}`,
      text: `${duration(longest.seconds / longest.visits)} in a visit that opens it`,
      href: '/usage?tab=pages',
    },
  ]
}

function sources({ facts, headline }) {
  const [top] = facts.source.filter(
    (x) =>
      // (not “No link”, nor “same day”)
      x.name.includes('.') &&
      !x.name.includes('stellaroptimizer') &&
      !x.name.includes('gi-beta73')
  )
  if (!top || top.visits < 5) return []
  return [
    {
      ...{ icon: 'link', weight: 4 },
      title: `Most links are followed from ${top.name}`,
      text: `${counted(top.visits, 'visit')}, ${percent(part(top.visits, headline.visits))} of all`,
      href: '/usage?tab=visitors',
    },
  ]
}

/** Not one that tells what went wrong: that is no feature nobody uses */
export const isFeatures = ({ group }) => !group.endsWith('problems')

function features({ uses, headline }) {
  const unused = uses
    .filter(isFeatures)
    .flatMap((x) => x.uses)
    .filter((x) => !x.visits)
  if (!unused.length || headline.visits < 200) return []
  return [
    {
      ...{ icon: 'ignore', weight: 2 },
      title: `Nobody used ${counted(unused.length, 'feature')}`,
      text: `${unused
        .slice(0, 3)
        .map((x) => x.label)
        .join(', ')}${unused.length > 3 ? ' and more' : ''}`,
      href: '/usage?tab=features',
    },
  ]
}

function broke({ problems, headline, before }) {
  const worst = most(
    problems.filter((x) => ['crash', 'died', 'start'].includes(x.name)),
    (x) => x.visits
  )
  if (!worst?.visits) return []
  const isMore = before && headline.broke > before.broke * 1.25
  if (headline.broke < 0.005 && !isMore) return []
  return [
    {
      ...{ icon: 'crash', tone: 'bad', weight: isMore ? 10 : 7 },
      title: `${percent(headline.broke)} of the visits broke`,
      text: `Mostly: ${worst.label.toLowerCase()}, ${counted(worst.visits, 'visit')}${isMore ? `; ${percent(before.broke)} before that` : ''}`,
      href: '/errors?level=high',
    },
  ]
}

/** The most telling first */
export const insightsOf = (numbers) =>
  [runs, languages, devices, newcomers, pages, sources, features, broke]
    .flatMap((find) => find(numbers))
    .sort((a, b) => b.weight - a.weight)
