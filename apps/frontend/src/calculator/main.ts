import type { AgentAnswer } from '@genshin-optimizer/gi/agent/catalog'
import { characterCalled } from '../../seo/characterNames'
import type { PageCharacter, PageData } from '../../seo/pageData'
import { CALCULATED } from '../../seo/pageData'
import { FIGHT_PARAM, fightOf, isSetting, USUAL } from '../../seo/settings'
import type { AskedMember, Rotation } from '../../seo/teamQuery'
import { copyLinkOf, readTeam, teamQuery } from '../../seo/teamQuery'
import { fill } from '../../seo/texts'
import { fmtInt } from '../../seo/words'
import { createTeamView } from './cards'
import { byId, el } from './dom'
import { createEngine, NotLoaded } from './engine'
import { createPicker } from './picker'
import { progressView } from './progress'
import type { ShownTeam, TeamAnswer } from './result'
import { createViews, teamAnswerOf } from './result'
import { wordsOf } from './words'

// juanlab: il nome di questo sito
const SITE_NAME = 'Juan-optimizer'
const TEAM_SIZE = 4
const SEARCH_SECONDS = 30

interface Slot {
  character?: PageCharacter
  /** A name in the link this page does not know: the engine may, and its answer names them */
  asked?: string
  constellation?: number
  /** Empty: the engine picks one */
  weapon: string
  refinement?: number
}

const data = JSON.parse(byId('calculator-data').textContent ?? '') as PageData
const { weapons } = data
const words = wordsOf(data)
const { live } = words
const { answeredTeam, warningsView } = createViews(words)
// (a page in another language is in that language's folder)
const root = new URL(data.words ? '../..' : '..', location.href)
const addressOf = (path: string) => new URL(path, root).href
const { characters } = data
const { cardsView, rotationView } = createTeamView(data, words, addressOf)
const engine = createEngine(
  {
    siteUrl: root.href.replace(/\/$/, ''),
    textUrl: addressOf(data.texts),
  },
  () =>
    // @ts-expect-error TS1470: Vite builds this as a module.
    new Worker(new URL('../app/agent/agent.worker.ts', import.meta.url), {
      type: 'module',
    })
)
const picker = createPicker(characters, words, addressOf)
const pageTitle = document.title

const form = byId('calculator') as HTMLFormElement
/** The page asks for the Energy Recharge everyone needs, not for the DPS */
const showsEnergy = form.dataset['shows'] === 'energy'
const slotList = byId('slots')
const output = byId('output')
const fightBar = document.querySelector<HTMLElement>('.fights')
const rotationField = byId('rotation') as HTMLTextAreaElement
const openerField = byId('opener') as HTMLTextAreaElement

let slots: readonly Slot[] = []
/** The rotation in the fields is one a search found: it goes with the team it was found for */
let isFound = false
/** Counts what was asked for: only the last one's answer is shown */
let asks = 0
/** What each address showed: Back shows it again */
const shown = new Map<string, AgentAnswer>()

const nameOf = ({ character, asked = '' }: Slot) =>
  character?.own ?? character?.name ?? asked
const usualRefinement = (rarity: number) => (rarity === 5 ? 1 : 5)
const weaponsOf = ({ character }: Slot) =>
  (character && weapons[character.weapon]) ?? []
const weaponOf = (slot: Slot) =>
  weaponsOf(slot).find(({ name }) => name === slot.weapon)

const slotOf = (character: PageCharacter): Slot => ({
  character,
  constellation: character.constellation,
  weapon: '',
})

function slotAsked({
  character: name,
  constellation,
  weapon = '',
  refinement,
}: AskedMember): Slot {
  const character = characterCalled(name, characters)
  const slot = { character, weapon }
  const known = weaponsOf(slot).find(
    (w) => w.name.toLowerCase() === weapon.toLowerCase()
  )
  return {
    character,
    ...(!character && { asked: name }),
    constellation: constellation ?? character?.constellation,
    weapon: known?.name ?? weapon,
    refinement:
      refinement ?? (known ? usualRefinement(known.rarity) : undefined),
  }
}

/** The one chosen over the page's numbers (seo/fight.js) */
const fightNow = () => {
  const fight = fightBar?.dataset['fight']
  return isSetting(fight) ? fight : USUAL
}
const queryOf = (members: readonly AskedMember[], rotation: Rotation) => {
  const fight = fightNow()
  const query = teamQuery(members, rotation)
  return fight === USUAL ? query : `${query}&${FIGHT_PARAM}=${fight}`
}

const askedOf = ({
  character,
  asked = '',
  constellation,
  weapon,
  refinement,
}: Slot): AskedMember => ({
  character: character?.name ?? asked,
  constellation,
  ...(weapon && { weapon, refinement }),
})

const writtenRotation = (): Rotation => ({
  rotation: rotationField.value.trim(),
  opener: openerField.value.trim(),
})

const inputOf = () => {
  const { rotation, opener } = writtenRotation()
  return {
    members: slots.map(
      ({ character, asked, constellation, weapon, refinement }) => ({
        character: character?.key ?? asked,
        ...(constellation !== undefined && { constellation }),
        ...(weapon && {
          weapon: { name: weapon, ...(refinement && { refinement }) },
        }),
      })
    ),
    ...(rotation && { rotation }),
    ...(rotation && opener && { opener }),
    fight: fightOf(fightNow()),
  }
}

function changeMembers(changed: readonly Slot[]) {
  slots = changed
  if (isFound) {
    rotationField.value = ''
    openerField.value = ''
    isFound = false
  }
  drawSlots()
}

function pick(at?: number) {
  engine.warmUp()
  picker.open({
    taken: () => slots.flatMap(({ character }) => character ?? []),
    title: () =>
      at === undefined
        ? fill(live.charactersPicked, { count: slots.length, of: TEAM_SIZE })
        : fill(live.inPlaceOf, { name: slots[at] ? nameOf(slots[at]) : '' }),
    onPick: (character) => {
      const picked = slotOf(character)
      changeMembers(
        at === undefined
          ? [...slots, picked]
          : slots.map((slot, i) => (i === at ? picked : slot))
      )
      return at !== undefined || slots.length === TEAM_SIZE
    },
  })
}

function select(
  label: string,
  value: string,
  options: readonly Node[],
  onPick: (value: string) => void
) {
  const field = el('select', { 'aria-label': label }, ...options)
  field.value = value
  field.onchange = () => onPick(field.value)
  return field
}
const option = (value: string, text = value) => el('option', { value }, text)

function weaponSelect(slot: Slot) {
  const all = weaponsOf(slot)
  const rarities = [...new Set(all.map(({ rarity }) => rarity))]
  return select(
    live.weapon,
    slot.weapon,
    [
      option('', live.freeWeapon),
      ...(slot.weapon && !weaponOf(slot) ? [option(slot.weapon)] : []),
      ...rarities.map((rarity) =>
        el(
          'optgroup',
          { label: `${rarity}★` },
          ...all
            .filter((weapon) => weapon.rarity === rarity)
            .map(({ name, own }) => option(name, own))
        )
      ),
    ],
    (name) => {
      slot.weapon = name
      const weapon = weaponOf(slot)
      slot.refinement = weapon && usualRefinement(weapon.rarity)
      drawSlots()
    }
  )
}

function slotView(slot: Slot, at: number) {
  const { character } = slot
  const name = nameOf(slot)
  return el(
    'li',
    { className: 'slot' },
    el(
      'button',
      {
        type: 'button',
        className: 'face',
        'aria-label': fill(live.pickAnother, { name }),
        onclick: () => pick(at),
      },
      character
        ? el('img', {
            className: `tile g${character.rarity}`,
            src: addressOf(character.icon),
            alt: '',
            width: 84,
            height: 84,
          })
        : el('span', { className: 'plus' }, '?')
    ),
    el('b', {}, name),
    el(
      'button',
      {
        type: 'button',
        className: 'remove',
        'aria-label': fill(live.remove, { name }),
        onclick: () => changeMembers(slots.filter((_, i) => i !== at)),
      },
      '×'
    ),
    el(
      'div',
      { className: 'fields' },
      weaponSelect(slot),
      select(
        live.constellation,
        String(slot.constellation ?? ''),
        [
          ...(slot.constellation === undefined ? [option('', 'C?')] : []),
          ...[0, 1, 2, 3, 4, 5, 6].map((c) =>
            option(String(c), words.constellation(c))
          ),
        ],
        (value) => {
          slot.constellation = value === '' ? undefined : Number(value)
        }
      ),
      !!slot.weapon &&
        select(
          live.refinement,
          String(slot.refinement ?? 1),
          [1, 2, 3, 4, 5].map((r) => option(String(r), words.refinement(r))),
          (value) => {
            slot.refinement = Number(value)
          }
        )
    )
  )
}

/** As the page has them at first (seo/calculator.mts) */
const emptySlot = () =>
  el(
    'li',
    { className: 'slot' },
    el(
      'button',
      { type: 'button', className: 'face g0', onclick: () => pick() },
      el('span', { className: 'plus' }, '+'),
      el('span', {}, live.character)
    )
  )

function drawSlots() {
  slotList.replaceChildren(
    ...Array.from({ length: TEAM_SIZE }, (_, i) => {
      const slot = slots[i]
      return slot ? slotView(slot, i) : emptySlot()
    })
  )
}

function showProgress() {
  const { view, show } = progressView(live)
  output.replaceChildren(view)
  view.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  return show
}

function copyButton() {
  const button = el(
    'button',
    { type: 'button', className: 'cta quiet' },
    live.copy
  )
  button.onclick = async () => {
    await navigator.clipboard.writeText(location.href)
    button.textContent = live.copied
    setTimeout(() => {
      button.textContent = live.copy
    }, 2000)
  }
  return button
}

/** Those the page could not tell from their names, as the answer calls them */
function learnNames(members: readonly Slot[], { team }: TeamAnswer) {
  team.members.forEach(({ character, constellation }, i) => {
    const slot = members[i]
    if (!slot || slot.character) return
    slot.character = characterCalled(character, characters)
    slot.constellation ??= constellation
  })
  drawSlots()
}

const dpsSum = ({ dps, damagePerRotation, rotationSeconds }: ShownTeam) => [
  el('strong', { className: 'figure' }, fmtInt(dps), el('small', {}, 'DPS')),
  el(
    'p',
    { className: 'note' },
    fill(live.total, {
      damage: fmtInt(damagePerRotation),
      seconds: rotationSeconds,
    })
  ),
]
const energySum = ({ dps, rotationSeconds }: ShownTeam) => [
  el('h2', {}, live.energyNeeded),
  el(
    'p',
    { className: 'note' },
    fill(live.energyNote, { seconds: rotationSeconds, dps: fmtInt(dps) })
  ),
]

function showAnswer(answer: AgentAnswer, members: readonly Slot[]) {
  const result = teamAnswerOf(answer)
  learnNames(members, result)
  const team = answeredTeam(result)
  const looks = members.map(({ character }) => character)
  document.title = fill(showsEnergy ? live.energyTitle : live.dpsTitle, {
    dps: fmtInt(team.dps),
    team: members.map(nameOf).join(', '),
  })
  output.replaceChildren(
    el(
      'section',
      { className: 'result', 'aria-label': live.result },
      el(
        'div',
        { className: 'sum' },
        el('div', {}, ...(showsEnergy ? energySum : dpsSum)(team)),
        el(
          'div',
          { className: 'go' },
          el(
            'a',
            {
              className: 'cta',
              href: answer.link ? copyLinkOf(answer.link) : root.href,
            },
            fill(live.open, { site: SITE_NAME })
          ),
          !showsEnergy &&
            el(
              'button',
              {
                type: 'button',
                className: 'cta quiet',
                title: fill(live.betterTakes, { seconds: SEARCH_SECONDS + 10 }),
                onclick: () => void findRotation(result),
              },
              live.better
            ),
          copyButton()
        )
      ),
      warningsView(team),
      cardsView(team, looks, showsEnergy),
      ...rotationView(team, looks)
    )
  )
}

/** Runs a tool for the team as it stands and shows its answer, under that team's address */
async function run(
  tool: string,
  input: object,
  rotationOf: (team: TeamAnswer) => Rotation
) {
  asks += 1
  const ask = asks
  const members = slots
  const asked = members.map(askedOf)
  const progress = showProgress()
  const isSearch = tool === 'search_rotations'
  try {
    // (the engine says what it does in English)
    const doing = data.words && (isSearch ? live.searching : live.working)
    const answer = await engine.run(tool, input, (p) =>
      progress(p.progress, doing ?? p.message)
    )
    if (ask !== asks) return
    const url = queryOf(asked, rotationOf(teamAnswerOf(answer)))
    shown.set(url, answer)
    if (url !== location.search) history.pushState(null, '', url)
    showAnswer(answer, members)
    document.dispatchEvent(new Event(CALCULATED))
    output.scrollIntoView({ behavior: 'smooth' })
  } catch (error) {
    if (ask !== asks) return
    output.replaceChildren(
      el(
        'p',
        { className: 'problem', role: 'alert' },
        error instanceof NotLoaded ? live.notLoaded : (error as Error).message
      )
    )
  }
}

function calculate() {
  const written = writtenRotation()
  return run('simulate_team', inputOf(), () => written)
}

/** Searches from the rotation shown; the best one then stands in the fields, and in the address */
function findRotation({ team: { rotation, opener } }: TeamAnswer) {
  const members = slots
  return run(
    'search_rotations',
    {
      ...inputOf(),
      rotation,
      ...(opener && { opener }),
      seconds: SEARCH_SECONDS,
    },
    ({ team: found }) => {
      if (slots === members) {
        rotationField.value = found.rotation
        openerField.value = found.opener ?? ''
        isFound = true
      }
      return found
    }
  )
}

/** What the team as it stands does, under its address: at once where it was calculated before */
function showTeam() {
  const url = queryOf(slots.map(askedOf), writtenRotation())
  history.replaceState(null, '', url)
  const known = shown.get(url)
  if (known) showAnswer(known, slots)
  // (one alone is where a team starts from)
  else if (slots.length > 1) void calculate()
}

function readAddress() {
  asks += 1
  const query = new URLSearchParams(location.search)
  slots = readTeam(query.get('team') ?? '').map(slotAsked)
  isFound = false
  rotationField.value = query.get('rotation') ?? ''
  openerField.value = query.get('opener') ?? ''
  if (rotationField.value)
    rotationField.closest('details')?.setAttribute('open', '')
  drawSlots()
  output.replaceChildren()
  document.title = pageTitle
  if (slots.length) showTeam()
}

form.onsubmit = (event) => {
  event.preventDefault()
  if (slots.length) void calculate()
  else pick()
}
form.oninput = ({ target }) => {
  if (target === rotationField || target === openerField) isFound = false
}
form.addEventListener('pointerdown', () => engine.warmUp(), { once: true })
document.addEventListener('click', (event) => {
  const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(
    'a[data-team]'
  )
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return
  event.preventDefault()
  history.pushState(null, '', link.search)
  readAddress()
})
document.addEventListener('stellar-fight', () => {
  asks += 1
  if (output.childElementCount) showTeam()
})
addEventListener('popstate', readAddress)
readAddress()
