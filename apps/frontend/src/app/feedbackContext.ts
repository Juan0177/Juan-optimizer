import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { newerBuild } from './updateCheck'

// juanlab: da Stellar Optimizer (apps/frontend/src/app/feedbackContext.ts), con le rotazioni lette dalla
// squadra (rotationDocuments) dove ora sono salvate.

/**
 * What goes with a feedback message, for debugging (the sender can leave it out): the page (route,
 * title, window, what is open on it), the device and browser, the app (version, language, data
 * counts, this device's settings), the last errors it hit with their stacks, the last steps taken
 * (pages opened, things clicked) and, on a team page, the team as it is set up and what its last
 * runs found; on a character page, that character. A copy of the whole database goes separately
 * (`dataSnapshot`), so the problem can be seen again with the sender's own data.
 */

/** The last errors the app hit (window errors, unhandled rejections, console.error) */
const recentErrors: { at: string; message: string; stack?: string }[] = []
const RECENT = 25
/** The last steps taken: pages opened and things clicked, oldest first */
const recentSteps: { at: string; step: string }[] = []
const STEPS = 40

const stackOf = (value: unknown) => {
  const stack =
    value instanceof Error
      ? value.stack
      : typeof (value as { componentStack?: unknown })?.componentStack ===
          'string'
        ? (value as { componentStack: string }).componentStack
        : undefined
  return stack?.trim().split('\n').slice(0, 14).join('\n').slice(0, 1600)
}
const note = (message: string, stack?: string) => {
  recentErrors.push({
    at: new Date().toISOString(),
    message: message.slice(0, 400),
    stack,
  })
  if (recentErrors.length > RECENT) recentErrors.shift()
}
const step = (text: string) => {
  recentSteps.push({ at: new Date().toISOString(), step: text.slice(0, 200) })
  if (recentSteps.length > STEPS) recentSteps.shift()
}

const oneLine = (text: string | null | undefined, max = 60) =>
  (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
/** An element's name as a screen reader says it (its label, else its text) */
function nameOf(el: Element) {
  const labelledBy = el.getAttribute('aria-labelledby')?.split(' ')[0]
  const input = el instanceof HTMLInputElement ? el : undefined
  return oneLine(
    el.getAttribute('aria-label') ||
      (labelledBy && document.getElementById(labelledBy)?.textContent) ||
      (input && (input.labels?.[0]?.textContent || input.placeholder)) ||
      el.getAttribute('title') ||
      el.textContent
  )
}
/** A window's name: its label, else its title or first heading (none when it has neither) */
const windowName = (el: Element) =>
  el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')
    ? oneLine(nameOf(el), 50)
    : oneLine(
        el.querySelector(
          'h1,h2,h3,h4,h5,h6,.MuiDialogTitle-root,.MuiCardHeader-title'
        )?.textContent,
        50
      )
const shown = (el: Element) =>
  el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'

const CLICKABLE =
  'button,a[href],summary,label,select,input,[role="button"],[role="tab"],[role="menuitem"],[role="option"],[role="checkbox"],[role="switch"],[role="radio"],[role="link"],[role="slider"]'
const route = () =>
  globalThis.location?.hash.slice(1).replace(/\?.*$/, '') || '/'

let installed = false
/** Starts keeping the last errors and steps (once) */
export function installFeedbackLog() {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('error', (e) =>
    note(
      `${e.message} (${e.filename?.split('/').pop()}:${e.lineno}:${e.colno})`,
      stackOf(e.error)
    )
  )
  window.addEventListener('unhandledrejection', (e) =>
    note(
      `Unhandled: ${String((e.reason as Error)?.message ?? e.reason)}`,
      stackOf(e.reason)
    )
  )
  const original = console.error
  console.error = (...args: unknown[]) => {
    try {
      note(
        args
          .map((a) =>
            a instanceof Error
              ? `${a.message}`
              : typeof a === 'string'
                ? a
                : typeof (a as { componentStack?: unknown })?.componentStack ===
                    'string'
                  ? '(components in the stack)'
                  : JSON.stringify(a)?.slice(0, 200)
          )
          .join(' '),
        args.map(stackOf).find(Boolean)
      )
    } catch {
      // (an error that cannot be shown: skipped)
    }
    original.apply(console, args)
  }
  step(`page ${route()}`)
  window.addEventListener('hashchange', () => step(`page ${route()}`))
  document.addEventListener(
    'click',
    (e) => {
      const el =
        e.target instanceof Element ? e.target.closest(CLICKABLE) : null
      if (!el || el.closest('[data-feedback-panel]')) return
      const role =
        el.getAttribute('role') ??
        (el instanceof HTMLInputElement ? el.type : el.tagName.toLowerCase())
      const input = el instanceof HTMLInputElement ? el : undefined
      const state =
        input && (input.type === 'checkbox' || input.type === 'radio')
          ? input.checked
            ? ' (on)'
            : ' (off)'
          : ''
      const dialog = el.closest('[role="dialog"],[role="alertdialog"]')
      const where = dialog && dialog !== el ? windowName(dialog) : ''
      step(
        `click ${role} “${nameOf(el)}”${state}${where ? ` in “${where}”` : dialog ? ' in a window' : ''}`
      )
    },
    true
  )
}

/** What is open on the page as the sender sees it: its windows, chosen tabs and switches */
export function pageView() {
  if (typeof document === 'undefined') return undefined
  const all = (selector: string) =>
    [...document.querySelectorAll(selector)].filter(
      (el) => shown(el) && !el.closest('[data-feedback-panel]')
    )
  const names = (els: Element[], max: number) =>
    [...new Set(els.map(nameOf).filter(Boolean))].slice(0, max)
  const switches = all(
    'input[type="checkbox"]:checked,[role="switch"][aria-checked="true"]'
  )
  return nonEmpty({
    windows: [
      ...new Set(
        all('[role="dialog"],[role="alertdialog"]').map(
          (el) => windowName(el) || 'a window'
        )
      ),
    ],
    tabs: names(all('[role="tab"][aria-selected="true"]'), 20),
    pressed: names(all('[aria-pressed="true"]'), 30),
    on: names(switches, 30),
    scroll: Math.round(globalThis.scrollY) || undefined,
    // (the page's words and figures as shown: its results, progress and notices)
    text: document.body.innerText
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' · ')
      .slice(0, PAGE_TEXT),
  })
}
/** The most of the page's text a message carries */
const PAGE_TEXT = 12_000

/** The device and browser, and how the page is running on it */
async function deviceContext() {
  const nav = globalThis.navigator as Navigator & {
    deviceMemory?: number
    userAgentData?: {
      brands: { brand: string; version: string }[]
      mobile: boolean
      platform: string
    }
    gpu?: {
      requestAdapter(): Promise<{
        info?: { vendor?: string; architecture?: string; description?: string }
      } | null>
    }
  }
  if (!nav) return undefined
  const within = <T>(promise: Promise<T> | undefined, ms: number) =>
    promise
      ? Promise.race([
          promise.catch(() => undefined),
          new Promise<undefined>((resolve) => setTimeout(resolve, ms)),
        ])
      : Promise.resolve(undefined)
  const [storage, persisted, adapter] = await Promise.all([
    within(nav.storage?.estimate?.(), 1000),
    within(nav.storage?.persisted?.(), 1000),
    within(nav.gpu?.requestAdapter(), 1500),
  ])
  const mb = (n: number | undefined) =>
    n === undefined ? '?' : Math.round(n / 1048576)
  const heap = (
    performance as Performance & {
      memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number }
    }
  ).memory
  const gpu = adapter?.info
  const matches = (query: string) => globalThis.matchMedia?.(query).matches
  return {
    browser: nav.userAgent,
    brands: nav.userAgentData?.brands
      .map((b) => `${b.brand} ${b.version}`)
      .join(', '),
    platform: nav.userAgentData?.platform || nav.platform || undefined,
    mobile: nav.userAgentData?.mobile,
    cores: nav.hardwareConcurrency,
    memoryGB: nav.deviceMemory,
    touch: nav.maxTouchPoints || undefined,
    screen: globalThis.screen ? `${screen.width}×${screen.height}` : undefined,
    theme: matches('(prefers-color-scheme: light)') ? 'light' : 'dark',
    reducedMotion: matches('(prefers-reduced-motion: reduce)') || undefined,
    heapMB: heap && `${mb(heap.usedJSHeapSize)} of ${mb(heap.jsHeapSizeLimit)}`,
    webgpu: !nav.gpu
      ? 'none'
      : adapter
        ? oneLine(
            [gpu?.vendor, gpu?.architecture, gpu?.description]
              .filter(Boolean)
              .join(' '),
            80
          ) || 'yes'
        : 'no adapter',
    storageMB: storage && `${mb(storage.usage)} of ${mb(storage.quota)}`,
    persisted,
    isolated: globalThis.crossOriginIsolated || undefined,
    offlineCache: nav.serviceWorker?.controller
      ? new URL(nav.serviceWorker.controller.scriptURL).pathname
      : undefined,
    openMinutes: Math.round(performance.now() / 60000),
    newerBuild: newerBuild(),
  }
}

/** This device's own settings (localStorage): short values as they are, long ones by size */
function deviceSettings() {
  const out: Record<string, string> = {}
  let room = 30_000
  try {
    const storage = globalThis.localStorage
    for (let i = 0; i < (storage?.length ?? 0); i++) {
      const key = storage.key(i)
      if (!key) continue
      const value = storage.getItem(key) ?? ''
      const kept =
        value.length <= 1500 && value.length <= room
          ? value
          : `(${value.length} characters)`
      room -= kept.length
      out[key] = kept
    }
  } catch {
    // (storage that cannot be read: left out)
  }
  return nonEmpty(out)
}

/** An object, unless it has nothing set (left out then) */
function nonEmpty<T extends object>(obj: T | undefined) {
  return obj &&
    Object.values(obj).some((v) =>
      v && typeof v === 'object' ? Object.keys(v).length : v !== undefined
    )
    ? obj
    : undefined
}

/** A saved value as JSON when it is JSON, else as written */
const parsed = (raw: string | undefined) => {
  if (!raw) return undefined
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

/** Energy settings without their timeline (made again from the rotation; the copy of the data has it) */
const withoutTimeline = (calculator: unknown) => {
  if (!calculator || typeof calculator !== 'object') return calculator
  const { timeline: _, ...rest } = calculator as Record<string, unknown>
  return rest
}

/** What the team's last runs found, as its Team optimize and KQM tabs show them */
function resultsContext(database: ArtCharDatabase, teamId: string) {
  const evaluation = (value: unknown) => {
    const e = value as
      | {
          total?: number
          members?: Record<string, number>
          unmet?: Record<string, number[]>
          shortfalls?: Record<string, unknown[]>
        }
      | undefined
    return (
      e && {
        total: e.total,
        members: e.members,
        unmet: nonEmpty(e.unmet),
        shortfalls: nonEmpty(e.shortfalls),
      }
    )
  }
  const run = database.teamOptResults.getRun(teamId)
  const result = run?.result
  const teamOptimize = run && {
    savedAt: new Date(run.savedAt).toISOString(),
    seconds: run.seconds,
    before: evaluation(result?.before),
    after: evaluation(result?.after),
    builds: result?.builds,
    weapons: result?.weapons,
    rounds: result?.rounds,
    alternatives: Array.isArray(result?.alternatives)
      ? result.alternatives.length
      : undefined,
  }
  const summary = database.teamKqmResults.getSummary(teamId)
  const kqm = summary && {
    ...summary,
    savedAt: new Date(summary.savedAt).toISOString(),
  }
  return nonEmpty({ teamOptimize, kqm })
}

/** A team as it is set up, for debugging */
function teamContext(database: ArtCharDatabase, teamId: string) {
  const team = database.teams.get(teamId)
  if (!team) return { id: teamId, missing: true }
  const members = teamOptMembers(database, teamId).map((m) => {
    const char = database.chars.get(m.characterKey)
    const weapon = m.isTc ? undefined : database.weapons.get(m.weaponId)
    const sets: Record<string, number> = {}
    for (const id of Object.values(m.artifactIds)) {
      const art = id ? database.arts.get(id) : undefined
      if (art) sets[art.setKey] = (sets[art.setKey] ?? 0) + 1
    }
    const { teamChar } = m
    return {
      key: m.characterKey,
      level: char?.level,
      ascension: char?.ascension,
      constellation: char?.constellation,
      talent: char?.talent,
      build: m.isTc ? 'tc' : m.loadoutDatum.buildType,
      // (the levels the team plays: a build of its own keeps its own)
      buildCharacter: m.isTc
        ? database.buildTcs.get(m.loadoutDatum.buildTcId)?.character
        : undefined,
      weapon: weapon && {
        key: weapon.key,
        level: weapon.level,
        refinement: weapon.refinement,
      },
      sets,
      // (the member's own settings in this team: its buffs' states, bonus stats, hit mode)
      hitMode: teamChar.hitMode,
      reaction: teamChar.reaction || undefined,
      infusionAura: teamChar.infusionAura || undefined,
      bonusStats: nonEmpty(teamChar.bonusStats),
      conditional: nonEmpty(teamChar.conditional),
      customTargets: teamChar.customMultiTargets.length || undefined,
    }
  })
  // (the attacks as a count per member, Team optimize's and KQM's: the rotation text makes them
  // again)
  const { attacks, excludedArts, kqm, energyCalculator, ...setup } =
    team.teamOpt ?? {}
  const counts = (list: Record<string, unknown[] | undefined> | undefined) =>
    Object.fromEntries(
      Object.entries(list ?? {}).map(([k, l]) => [k, l?.length ?? 0])
    )
  const {
    attacks: kqmAttacks,
    energyCalculator: kqmEnergyCalculator,
    ...kqmSetup
  } = kqm ?? {}
  // (each tab's written rotation, as the team keeps it)
  const written = (mode: 'inventory' | 'kqm') => {
    const document = team.rotationDocuments?.[mode]
    if (!document) return undefined
    const timing = (() => {
      try {
        return document.Timing ? JSON.parse(document.Timing) : undefined
      } catch {
        return document.Timing
      }
    })()
    return nonEmpty({
      text: document.Text,
      draft: document.Draft,
      opener: document.Opener,
      useAttacks: document.UseAttacks,
      timing,
      // (juanlab: the KQM tab's rotations per constellation and per combination, saved with it)
      ...(mode === 'kqm' && {
        constellations: parsed(document.ConstellationRotations),
        combinations: parsed(document.CombinationRotations),
      }),
    })
  }
  return {
    id: teamId,
    name: team.name,
    members,
    enemy: nonEmpty(team.enemyOverride),
    enemyPreset: team.enemyPreset,
    conditional: nonEmpty(team.conditional),
    teamOpt: {
      ...setup,
      energyCalculator: withoutTimeline(energyCalculator),
      attacks: counts(attacks),
      excludedArts: Array.isArray(excludedArts)
        ? excludedArts.length
        : undefined,
      kqm: kqm && {
        ...kqmSetup,
        energyCalculator: withoutTimeline(kqmEnergyCalculator),
        attacks: counts(kqmAttacks),
      },
    },
    rotation: {
      ...written('inventory'),
      kqm: written('kqm'),
    },
    results: resultsContext(database, teamId),
  }
}

/**
 * What settles most reports when the rest is too large: the members, both tabs' rotation text and
 * how their energy and Bursts are set
 */
function essentials(team: Record<string, unknown> | undefined) {
  if (!team) return undefined
  const teamOpt = team.teamOpt as Record<string, unknown> | undefined
  const rotation = team.rotation as Record<string, unknown> | undefined
  const energy = (settings: Record<string, unknown> | undefined) =>
    settings && {
      energySource: settings.energySource,
      energyRecharge: settings.energyRecharge,
      burstEvery: Object.fromEntries(
        Object.entries(
          ((settings.energyCalculator as Record<string, unknown> | undefined)
            ?.members ?? {}) as Record<string, { burstEvery?: number }>
        ).map(([k, m]) => [k, m?.burstEvery])
      ),
      constellations: settings.constellations,
      lockedWeapons: settings.lockedWeapons,
      standard: settings.standard,
      memberStandards: settings.memberStandards,
    }
  const kqmRotation = rotation?.kqm as Record<string, unknown> | undefined
  return {
    id: team.id,
    name: team.name,
    members: (team.members as Record<string, unknown>[] | undefined)?.map(
      ({
        key,
        level,
        constellation,
        talent,
        build,
        buildCharacter,
        weapon,
        sets,
      }) => ({
        key,
        level,
        constellation,
        talent,
        build,
        buildCharacter,
        weapon,
        sets,
      })
    ),
    teamOpt: {
      ...energy(teamOpt),
      rotationTime: teamOpt?.rotationTime,
      kqm: energy(teamOpt?.kqm as Record<string, unknown> | undefined),
    },
    rotation: {
      text: rotation?.text,
      opener: rotation?.opener,
      kqm: kqmRotation && {
        text: kqmRotation.text,
        opener: kqmRotation.opener,
      },
    },
  }
}

/** A character as it is in the database (its page's subject) */
function characterContext(database: ArtCharDatabase, key: string) {
  const char = database.chars.get(key as never)
  if (!char) return { key, missing: true }
  const { key: _, ...rest } = char as unknown as Record<string, unknown>
  return { key, ...rest }
}

/** A crash the page showed its error screen for */
export interface FeedbackCrash {
  name: string
  message: string
  stack?: string
  componentStack?: string
}

/** The page, the device, the app and (on a team or character page) its subject, for a message */
export async function feedbackContext(
  database: ArtCharDatabase,
  pathname: string,
  extra: {
    language?: string
    gender?: string
    view?: ReturnType<typeof pageView>
    crash?: FeedbackCrash
  }
) {
  const context: Record<string, unknown> = {
    page: {
      route: pathname,
      title: globalThis.document?.title,
      window: `${globalThis.innerWidth}×${globalThis.innerHeight} @${globalThis.devicePixelRatio ?? 1}x`,
      language: extra.language,
      online: globalThis.navigator?.onLine,
    },
    view: extra.view,
    crash: extra.crash,
    device: await deviceContext().catch(() => undefined),
    app: {
      gender: extra.gender,
      data: {
        characters: database.chars.keys.length,
        weapons: database.weapons.keys.length,
        artifacts: database.arts.keys.length,
        teams: database.teams.keys.length,
      },
    },
    errors: recentErrors.length ? [...recentErrors] : undefined,
    steps: recentSteps.length ? [...recentSteps] : undefined,
    settings: deviceSettings(),
  }
  try {
    const team = /^\/teams\/([^/]+)/.exec(pathname)?.[1]
    if (team && team !== 'import')
      context.team = teamContext(database, decodeURIComponent(team))
    const character = /^\/characters\/([^/]+)/.exec(pathname)?.[1]
    if (character)
      context.character = characterContext(
        database,
        decodeURIComponent(character)
      )
  } catch (e) {
    context.contextError = String((e as Error)?.message ?? e)
  }
  return capped(context)
}

/** The most a message's details may take (juanlab: JuanLab's Worker keeps up to 60 000) */
export const MAX_CONTEXT_CHARS = 60_000
/** The details, made small enough: the largest parts left out first, as the record says */
function capped(context: Record<string, unknown>) {
  const size = () => JSON.stringify(context).length
  const team = context.team as
    | {
        rotation?: Record<string, unknown>
        members?: object[]
        results?: Record<string, unknown>
      }
    | undefined
  // (each tab's rotation: the KQM tab's own and Team optimize's)
  const rotations = () =>
    [team?.rotation, ...Object.values(team?.rotation ?? {})].filter(
      (r): r is Record<string, unknown> => !!r && typeof r === 'object'
    )
  const cut = (field: string) => () =>
    rotations().forEach((r) => delete r[field])
  const cuts: [string, () => void][] = [
    ['device settings', () => delete context.settings],
    [
      'page text',
      () => context.view && delete (context.view as { text?: string }).text,
    ],
    ['rotation timing', cut('timing')],
    ['rotation draft', cut('draft')],
    ['combination rotations', cut('combinations')],
    ['constellation rotations', cut('constellations')],
    ['character', () => delete context.character],
    [
      'rotation timing (KQM)',
      () =>
        delete (team?.rotation?.kqm as Record<string, unknown> | undefined)
          ?.timing,
    ],
    ['last results', () => team && delete team.results],
    [
      'members’ buff states',
      () =>
        team?.members?.forEach(
          (m) => delete (m as { conditional?: unknown }).conditional
        ),
    ],
  ]
  const leftOut: string[] = []
  for (const [what, cut] of cuts) {
    if (size() <= MAX_CONTEXT_CHARS) break
    cut()
    leftOut.push(what)
  }
  if (leftOut.length) context.leftOut = leftOut
  if (size() <= MAX_CONTEXT_CHARS) return context
  // (still too large: the essentials of the team, else none of it)
  const kept = {
    page: context.page,
    view: context.view,
    crash: context.crash,
    device: context.device,
    app: context.app,
    errors: context.errors,
    steps: context.steps,
    team: essentials(context.team as Record<string, unknown> | undefined),
    leftOut: ['too large: the team’s essentials only'],
  }
  return JSON.stringify(kept).length <= MAX_CONTEXT_CHARS
    ? kept
    : { page: context.page, app: context.app, leftOut: ['too large'] }
}

/** The most the copy of the data may take once compressed (base64 characters; the Worker refuses more) */
export const MAX_DATA_CHARS = 8_000_000
/**
 * A copy of the sender's whole database, as Settings → Download makes it (the GOOD file), gzipped
 * and in base64; none when the browser cannot compress or it is still too large
 */
export async function dataSnapshot(database: ArtCharDatabase) {
  if (typeof CompressionStream === 'undefined') return undefined
  const json = JSON.stringify(database.exportGOOD())
  const gzipped = await new Response(
    new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))
  ).blob()
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(gzipped)
  })
  const value = url.slice(url.indexOf(',') + 1)
  return value.length <= MAX_DATA_CHARS ? value : undefined
}
