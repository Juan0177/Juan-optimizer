// Where visits come from, and how far the newcomers from each site get.

/** In place of a site: the browser was here earlier that day, its visit had ended meanwhile */
export const SAME_DAY = 'same day'

/** Sites with several addresses, and the apps that open links of theirs */
const FAMILIES = [
  ['Reddit', /(^|\.)reddit(\.com)?$|^com\.reddit\./],
  ['Google', /^google\.[a-z.]+$|^com\.google\.android\.googlequicksearchbox$/],
  ['X (Twitter)', /^(t\.co|x\.com|twitter\.com|com\.twitter\.android)$/],
]
export const familyOf = (source) =>
  FAMILIES.find(([, hosts]) => hosts.test(source))?.[0] ?? source

const SEARCH =
  /(^|\.)(google|bing|duckduckgo|yandex|ya|yahoo|baidu|sogou|so|naver|daum|ecosia|qwant|startpage|seznam|coccoc|petalsearch)\.[a-z.]+$|^search\.brave\.com$|^com\.google\.android\.googlequicksearchbox$/
/** A search engine, none of its other services: gemini.google.com is a chat */
export const isSearch = (source) =>
  SEARCH.test(source) &&
  !/^(gemini|docs|mail|accounts|classroom|sites|translate)\./.test(source)

export const isNew = (visit) => visit.firsts.includes('ever')
/** (of a page that never started nobody knows) */
const isSameDay = ({ source, had_data, firsts }) =>
  !source && had_data !== null && !firsts.includes('day')

/** How many of some first visits took each step */
export function stepsOf(visits) {
  const took = (step) =>
    visits.filter((visit) => visit.steps.includes(step)).length
  return {
    visits: visits.length,
    left: visits.filter((visit) => visit.seconds < 10).length,
    data: took('data'),
    team: took('team'),
    run: took('run'),
  }
}

/** The newcomers' way, for each site they came from: the most first */
export const newcomersFrom = (visits) =>
  [...Map.groupBy(visits.filter(isNew), ({ source }) => familyOf(source))]
    .map(([name, its]) => ({ name, ...stepsOf(its) }))
    .sort((a, b) => b.visits - a.visits || (a.name < b.name ? -1 : 1))

/** The ranked sources, with `SAME_DAY` apart from those who came without a link */
export function withSameDay(sources, visits) {
  const its = visits.filter(isSameDay)
  const same = {
    visits: its.length,
    times: its.length,
    seconds: its.reduce((sum, { seconds }) => sum + seconds, 0),
  }
  return sources
    .flatMap((x) =>
      x.name
        ? x
        : [
            {
              name: '',
              visits: x.visits - same.visits,
              times: x.times - same.times,
              seconds: x.seconds - same.seconds,
            },
            { name: SAME_DAY, ...same },
          ]
    )
    .filter(({ visits }) => visits)
    .sort((a, b) => b.visits - a.visits || (a.name < b.name ? -1 : 1))
}
