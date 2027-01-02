/**
 * The card ChatGPT, Claude and others show with a team's DPS (tools/mcp-worker answers them and names
 * this script). The site's own numbers are there at once; for any other team it runs the site's
 * calculator, on the device it is shown on.
 */
import type { AgentAnswer } from '@genshin-optimizer/gi/agent/catalog'
import { characterCalled } from '../../seo/characterNames'
import type { FactsIndex, TeamFacts, TeamReply } from '../../seo/facts'
import { factsFile, INDEX_FILE, TEAM_REPLY } from '../../seo/facts'
import { fightOf, USUAL } from '../../seo/settings'
import { CALCULATOR_PATH, copyLinkOf, teamQuery } from '../../seo/teamQuery'
import { fmtInt, list, pct } from '../../seo/words'
import type { Child } from '../calculator/dom'
import { el } from '../calculator/dom'
import { createEngine, NotLoaded } from '../calculator/engine'
import { progressView } from '../calculator/progress'
import type { ShownTeam } from '../calculator/result'
import { createViews, teamAnswerOf } from '../calculator/result'
import { ENGLISH } from '../calculator/words'
import type { ChatLook, ToolResult } from './host'
import { connectToChat } from './host'
import { STYLES } from './styles'

const SITE_NAME = 'Stellar Optimizer'
const { answeredTeam, detailsView, readyTeam, sharesView, warningsView } =
  createViews(ENGLISH)
// @ts-expect-error TS1470: Vite builds this as a module.
const site = new URL(/* @vite-ignore */ '..', import.meta.url)
async function read<Facts>(file: string): Promise<Facts> {
  const response = await fetch(new URL(file, site))
  if (!response.ok) throw new Error(`${file}: ${response.status}`)
  return response.json()
}
const index = read<FactsIndex>(INDEX_FILE)
// (whoever needs it hears of it)
index.catch(() => {})

const card = el('main')
const show = (...views: Child[]) => {
  card.replaceChildren(...views.flatMap((view) => view || []))
}

const waitingView = () =>
  el(
    'ul',
    { className: 'shares waiting', 'aria-label': 'Loading' },
    ...Array.from({ length: 4 }, () =>
      el(
        'li',
        {},
        el('span', { className: 'portrait' }),
        el('span', { className: 'line' }),
        el('span', { className: 'track' })
      )
    )
  )

const actionsView = (...links: [text: string, url: string][]) =>
  el(
    'div',
    { className: 'actions' },
    ...links.map(([text, href], i) =>
      el('a', { href, className: i ? '' : 'cta' }, text)
    )
  )

/** Portraits and names, where the site knows them */
async function looksOf(names: readonly string[]) {
  const { characters } = await index
  return names.map((name) => {
    const character = characterCalled(name, characters)
    return (
      character && { ...character, icon: new URL(character.icon, site).href }
    )
  })
}

async function showTeam(
  team: ShownTeam,
  link: string,
  change: string,
  name?: string
) {
  const looks = await looksOf(team.members.map((m) => m.character)).catch(
    () => []
  )
  show(
    name && el('p', { className: 'name' }, name),
    ...sharesView(team, looks),
    warningsView(team),
    el(
      'details',
      {},
      el('summary', {}, 'Builds and rotation'),
      ...detailsView(team, looks)
    ),
    actionsView([`Open in ${SITE_NAME}`, link], ['Change the team', change])
  )
}

const inputOf = ({ members, rotation, opener }: TeamReply) => ({
  members: members.map(({ weapon, refinement, ...member }) => ({
    ...member,
    ...(weapon && {
      weapon: { name: weapon, ...(refinement && { refinement }) },
    }),
  })),
  ...(rotation && { rotation, ...(opener && { opener }) }),
  // (as the numbers on the site's pages)
  fight: fightOf(USUAL),
})

/**
 * A page may only start workers from scripts of its own: this one loads ours, and hands on what it is
 * told until then. A module that imports ours would be shorter, but chats that allow our scripts do
 * not allow them as workers, which a module's imports count as. Ours could start no others (WebKit
 * says so late), and is as fast without.
 */
const startWorker = (script: URL) =>
  new Worker(
    URL.createObjectURL(
      new Blob(
        [
          `self.Worker = undefined
const early = []
self.onmessage = (event) => early.push(event)
import(${JSON.stringify(script.href)}).then(
  () => early.forEach((event) => self.onmessage(event)),
  (error) => setTimeout(() => { throw error })
)`,
        ],
        { type: 'text/javascript' }
      )
    )
  )

async function calculate(
  asked: TeamReply,
  onProgress: (share: number, message: string) => void
): Promise<AgentAnswer> {
  const { engine: script, texts } = await index
  const engine = createEngine(
    {
      siteUrl: site.href.replace(/\/$/, ''),
      textUrl: new URL(texts, site).href,
    },
    () => startWorker(new URL(script, site))
  )
  try {
    return await engine.run('simulate_team', inputOf(asked), (p) =>
      onProgress(p.progress, p.message)
    )
  } finally {
    engine.rest()
  }
}

/** The result in words: the model has only seen that the card would calculate it */
function inWords({
  dps,
  rotationSeconds,
  members,
  rotation,
  opener,
}: ShownTeam) {
  const parts = members.map(
    ({ character, constellation, weapon, dps: own, sharePercent }) =>
      `${character} C${constellation} with ${weapon.name} R${weapon.refinement}: ${fmtInt(own)} DPS (${pct(sharePercent)})`
  )
  return `Calculated by ${SITE_NAME} on the player's device: ${list(members.map((m) => m.character))} do ${fmtInt(dps)} DPS in a rotation of ${rotationSeconds} s.\n${parts.join('\n')}\nRotation: ${rotation}${opener ? `\nPlayed once, before it: ${opener}` : ''}`
}

/** Chats show the cards of an old conversation again: only one that is looked at calculates */
const onceSeen = () =>
  new Promise<void>((resolve) => {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(({ isIntersecting }) => isIntersecting)) return
      observer.disconnect()
      resolve()
    })
    observer.observe(card)
  })

async function showCalculated(asked: TeamReply, calculator: string) {
  const progress = progressView(ENGLISH.live)
  show(progress.view)
  await onceSeen()
  try {
    const answer = await calculate(asked, progress.show)
    const team = answeredTeam(teamAnswerOf(answer))
    const link = answer.link ? copyLinkOf(answer.link) : site.href
    await showTeam(team, link, calculator)
    await chat.tellModel(inWords(team)).catch(() => {})
  } catch (error) {
    show(
      el(
        'p',
        { role: 'alert' },
        error instanceof NotLoaded
          ? 'It could not be calculated here.'
          : (error as Error).message
      ),
      actionsView([`Calculate it in ${SITE_NAME}`, calculator])
    )
  }
}

async function showResult({ _meta, isError }: ToolResult, input: unknown) {
  const asked = (_meta?.[TEAM_REPLY] ?? input) as TeamReply | undefined
  if (isError || !asked) return show()
  const { members, page } = asked
  const calculator = new URL(CALCULATOR_PATH + teamQuery(members, asked), site)
    .href
  const ready =
    page && (await read<TeamFacts>(factsFile(page)).catch(() => undefined))
  if (ready)
    await showTeam(
      readyTeam(ready),
      copyLinkOf(ready.link),
      calculator,
      ready.name
    )
  else await showCalculated(asked, calculator)
}

const fonts = el('style')
function applyLook({ theme, styles, safeAreaInsets }: ChatLook) {
  const { style } = document.documentElement
  if (theme) style.colorScheme = theme
  for (const [name, value] of Object.entries(styles?.variables ?? {}))
    if (value) style.setProperty(name, value)
  if (styles?.css?.fonts) fonts.textContent = styles.css.fonts
  if (safeAreaInsets) {
    const { top, right, bottom, left } = safeAreaInsets
    document.body.style.padding = `${top}px ${right}px ${bottom}px ${left}px`
  }
}

document.head.append(fonts, el('style', {}, STYLES))
document.body.replaceChildren(card)
show(waitingView())
const chat = connectToChat(SITE_NAME, {
  onResult: (result, input) => void showResult(result, input),
  onLook: applyLook,
})
document.addEventListener('click', (event) => {
  const link = (event.target as Element | null)?.closest('a')
  if (!link) return
  event.preventDefault()
  void chat.openLink(link.href)
})
