// What came with a message: the page it was sent from, the team as it was set up, its rotation and
// last results, and what was done before. Reports of older versions have less of it.
import {
  ago,
  art,
  button,
  chip,
  clockOf,
  copied,
  counted,
  dateOf,
  duration,
  el,
  elementIcon,
  fill,
  icon,
  nothing,
  number,
  percent,
  segmented,
} from './parts.js'

const ELEMENTS = [
  ...['pyro', 'hydro', 'electro', 'cryo', 'anemo', 'geo', 'dendro'],
]

// Words

/** Puts back the spaces between what stands apart on the page: `Teams97`, `FaruzanLv.90C6` */
export const spaced = (text) =>
  text
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{L}{3})(\d)/gu, '$1 $2')
    .replace(/(\d)(Lv\.|ER |C\d|\p{Lu}\p{Ll})/gu, '$1 $2')
    .replace(/(%|DPS|\dK)(?=[\p{L}\d])/gu, '$1 ')
    .replace(/^(\d)(R\d)/, '$1 $2')

const megabytes = (bytes) =>
  bytes < 1e6 ? `${number(bytes / 1e3)} KB` : `${(bytes / 1e6).toFixed(1)} MB`
const yes = (is) => (is ? 'Yes' : 'No')
const compact = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumSignificantDigits: 4,
})
const signed = (part) => `${part < 0 ? '−' : '+'}${percent(Math.abs(part))}`

function releasesAfter(version, releases) {
  const at = releases.findIndex(([name]) => name === version)
  if (at < 0) return undefined
  return at ? `${counted(at, 'release')} ago` : 'The newest one'
}

/** A message as text, to paste in a chat or an issue */
export const reportText = (item, facts) =>
  [
    `Feedback ${item.id} (${item.kind}), ${dateOf(item.at)} ${clockOf(item.at)}`,
    `${item.pageName ?? item.page}, ${item.site} v${item.version}, ${item.browser} on ${item.system}`,
    item.about?.members.length &&
      `Team: ${item.about.members.map((key) => facts?.characters[key]?.name ?? key).join(', ')}`,
    item.contact && `From: ${item.contact}`,
    '',
    item.message,
  ]
    .filter((line) => line !== undefined && line !== 0)
    .join('\n')

// Parts

const pairs = (list) =>
  el(
    'dl.pairs',
    {},
    list
      .filter(([, value]) => value !== undefined && value !== '')
      .map(([name, value]) =>
        el('div', {}, el('dt', {}, name), el('dd', {}, value))
      )
  )
const block = (title, ...content) =>
  el('section.block', {}, title && el('h3', {}, title), content)
const folded = (title, ...content) =>
  el(
    'details.folded',
    {},
    el('summary', {}, icon('expand', 16), title),
    content
  )
const codeOf = (text) => el('pre', {}, text)

function strip(item, details, { releases }) {
  const { app, page } = details ?? {}
  const { characters, weapons, artifacts, teams } = app?.data ?? {}
  const fact = (name, label, value, more) =>
    el(
      'div.fact',
      {},
      icon(name, 20),
      el('span', {}, label),
      el('b', {}, value),
      more && el('small', {}, more)
    )
  return el(
    'div.strip',
    {},
    fact(
      'page',
      'Page',
      item.pageName ?? 'Unknown page',
      (page?.title ?? '').replace(/ - Stellar Optimizer.*$/, '') || item.page
    ),
    fact(
      'link',
      item.site,
      `v${item.version}`,
      releasesAfter(item.version, releases)
    ),
    fact(
      item.device in { phone: 1, tablet: 1 } ? item.device : 'desktop',
      item.system,
      item.browser,
      page?.window && `Window ${page.window.replace(' @', ', ')}`
    ),
    app &&
      fact(
        'data',
        'Their data',
        counted(characters, 'character'),
        `${number(weapons)} weapons, ${number(artifacts)} artifacts, ${counted(teams, 'team')}`
      ),
    item.data > 0 &&
      el(
        'a.fact',
        {
          href: `/data?${new URLSearchParams({ key: item.key })}`,
          ...{ download: true, target: '_blank' },
          title: 'As a file for Settings → Import on the site',
        },
        icon('download', 20),
        el('span', {}, 'Their database'),
        el('b', {}, 'Download'),
        el('small', {}, `${megabytes(item.data)} packed`)
      )
  )
}

const BUILDS = {
  equipped: 'Equipped',
  real: 'Saved build',
  tc: 'Theorycraft build',
}
const weaponArt = ({ key, refinement }, { weapons }, size) =>
  el(
    'span.badged',
    {},
    art('weapon', key, { name: key, ...weapons[key], size }),
    refinement && el('i', {}, `R${refinement}`)
  )
const setArt = ([key, count], { sets }, size) =>
  el(
    'span.badged',
    {},
    art('set', key, { name: sets[key] ?? key, size }),
    el('i', {}, count)
  )

function memberCard(member, game, gender) {
  const { key, talent, weapon, sets = {} } = member
  const known = game.characters[key] ?? {}
  const worn = Object.entries(sets).filter(([, count]) => count > 1)
  return el(
    'div.member',
    { class: known.element && `is-${known.element}` },
    el(
      'div.face',
      {},
      art('character', key, { ...known, gender }),
      known.element &&
        el('span.of-element', {}, elementIcon(known.element, 18)),
      member.constellation !== undefined &&
        el('span.of-constellation', {}, `C${member.constellation}`),
      el('div.level', {}, member.level ? `Lv. ${member.level}` : 'Not added')
    ),
    el('b', {}, known.name ?? key),
    el(
      'div.gear',
      {},
      weapon && weaponArt(weapon, game, 40),
      worn.map((set) => setArt(set, game, 40))
    ),
    weapon && el('span', {}, game.weapons[weapon.key]?.name ?? weapon.key),
    el(
      'small',
      {},
      [
        talent && `${talent.auto} · ${talent.skill} · ${talent.burst}`,
        BUILDS[member.build],
      ]
        .filter(Boolean)
        .join(', ')
    )
  )
}

function enemyPart(enemy) {
  const resOf = (name) => enemy[`${name}_enemyRes_`]
  const all = [...ELEMENTS, 'physical']
  const isSame = new Set(all.map(resOf)).size === 1
  const ignored = [
    [enemy.enemyDefRed_, 'less DEF'],
    [enemy.enemyDefIgn_, 'DEF ignored'],
  ].filter(([value]) => value)
  return el(
    'div.enemy',
    {},
    el('b', {}, `Enemy Lv. ${enemy.enemyLevel}`),
    isSame
      ? chip(`${resOf('pyro')}% RES to all`)
      : all.map((name) =>
          el(
            'span.chip',
            { class: `ink-${name}`, title: `${name} RES` },
            name === 'physical' ? 'Phys' : elementIcon(name),
            `${resOf(name)}%`
          )
        ),
    ignored.map(([value, what]) => chip(`${value}% ${what}`))
  )
}

/** `{ Vesna: { skillArmed: 'on' } }` as lines, the names as in the game */
const switchesOf = (conditional, { characters, weapons, sets }) =>
  Object.entries(conditional ?? {})
    .map(([source, states]) => [
      characters[source]?.name ??
        weapons[source]?.name ??
        sets[source] ??
        spaced(source),
      Object.entries(states)
        .map(([name, value]) => (value === 'on' ? name : `${name} ${value}`))
        .join(', '),
    ])
    .filter(([, states]) => states)

function teamPart({ members, enemy, conditional }, game, gender) {
  const own = members
    .map((member) => [
      game.characters[member.key]?.name ?? member.key,
      switchesOf(member.conditional, game),
      member.bonusStats && Object.entries(member.bonusStats),
    ])
    .filter(([, switches, bonus]) => switches.length || bonus)
  const forTeam = switchesOf(conditional, game)
  return [
    el(
      'div.members',
      {},
      members.map((member) => memberCard(member, game, gender))
    ),
    enemy && enemyPart(enemy),
    forTeam.length > 0 && block('Set for the whole team', pairs(forTeam)),
    own.length > 0 &&
      folded(
        'Switches set by hand',
        own.map(([name, switches, bonus]) =>
          block(
            name,
            pairs([
              ...switches,
              ...(bonus ?? []).map(([stat, value]) => [`Bonus ${stat}`, value]),
            ])
          )
        )
      ),
  ]
}

const wordsIn = (name) => name.toLowerCase().match(/[\p{L}]+/gu) ?? []
/** Whose turn a part of a rotation is: `Mav hE` → Mavuika's, `hE` */
function turnOf(text, members, characters) {
  const words = text.split(/\s+/)
  for (const key of members) {
    const names = [
      ...wordsIn(characters[key]?.name ?? key),
      ...(key.startsWith('Traveler') ? ['lumine', 'aether'] : []),
    ]
    const isName = (word) =>
      word.length > 2 &&
      names.some((name) => name.startsWith(word.toLowerCase()))
    const used = words.findIndex((word) => !isName(word))
    if (used) return { key, moves: words.slice(used < 0 ? words.length : used) }
  }
  return { moves: words }
}
function turns(text, members, { characters }, gender) {
  return el(
    'div.turns',
    {},
    text
      .split(/\s*(?:->|>|→|\n)\s*/)
      .filter(Boolean)
      .map((part) => {
        const { key, moves } = turnOf(part.trim(), members, characters)
        return el(
          'span.turn',
          {
            class: key && `is-${characters[key]?.element}`,
            title: characters[key]?.name,
          },
          key &&
            art('character', key, { ...characters[key], size: 28, gender }),
          moves.length
            ? moves.map((move) => el('code', {}, move))
            : el('code', {}, 'swap')
        )
      })
  )
}
const EDITS = {
  playerSkill: (x) => ['Player skill', x],
  rotations: (x) => ['Rotations counted', x],
  countOpener: (x) => ['Opener counted', yes(x)],
  swapFrames: (x) => ['Swap', `${x} frames`],
  pingMs: (x) => ['Ping', `${x} ms`],
  edits: (x) => ['Timings edited', Object.keys(x).length || undefined],
}
function rotationPart(rotation, members, game, gender) {
  const written = (title, { text, opener, timing = {}, draft }) =>
    text &&
    block(
      title,
      turns(text, members, game, gender),
      opener && [el('h4', {}, 'Opener'), turns(opener, members, game, gender)],
      pairs(
        Object.entries(timing).map(
          ([name, value]) => EDITS[name]?.(value) ?? [name, String(value)]
        )
      ),
      el(
        'div.as-text',
        {},
        el('code', {}, text),
        button(
          { icon: 'copy', look: 'quiet', title: 'Copy the rotation' },
          () => copied(text, 'Rotation copied')
        )
      ),
      draft &&
        draft !== text && [
          el('h4', {}, 'Written, but not in use yet'),
          codeOf(draft),
        ]
    )
  return [
    written(rotation.kqm ? 'Team optimize' : '', rotation),
    rotation.kqm && written('KQM Theorycrafting', rotation.kqm),
    !rotation.text && rotation.draft && codeOf(rotation.draft),
  ]
}

/** Each member's part of the damage; `before`: what it was */
function sharesPart(totals, before, game, gender, more = () => []) {
  const sum = Object.values(totals).reduce((a, b) => a + b, 0)
  const top = Math.max(...Object.values(totals), ...Object.values(before ?? {}))
  return el(
    'div.shares',
    {},
    Object.entries(totals).map(([key, total]) => {
      const known = game.characters[key] ?? {}
      const old = before?.[key]
      return el(
        'div.share-row',
        { class: known.element && `is-${known.element}` },
        art('character', key, { ...known, size: 32, gender }),
        el('b', {}, known.name ?? key),
        el(
          'div.track',
          {},
          el('div.fill', { style: { width: `${(total / top) * 100}%` } }),
          old > 0 &&
            el('i', {
              title: 'With what was equipped',
              style: { left: `${(old / top) * 100}%` },
            })
        ),
        el('span.num', {}, compact.format(total)),
        el('span.num.muted', {}, percent(total / sum)),
        el('div.extra', {}, more(key))
      )
    })
  )
}
const headed = (dps, note, ...more) =>
  el(
    'div.result-head',
    {},
    el('b', {}, number(dps)),
    el('span', {}, 'team DPS'),
    more,
    el('small', {}, note)
  )

function resultsPart({ teamOptimize, kqm }, team, game, gender) {
  const optimized = () => {
    const { after, before, seconds, savedAt } = teamOptimize
    const time = team.teamOpt?.rotationTime
    const gain = before?.total > 0 && after.total / before.total - 1
    const short = Object.entries(after.shortfalls ?? {}).flatMap(
      ([key, list]) =>
        list.map(({ path, value, min }) =>
          chip(
            `${game.characters[key]?.name ?? key}: ${spaced(path.at(-1).replace(/_$/, ''))} ${percent(value)} of ${percent(min)}`,
            { icon: 'errors', look: 'warn' }
          )
        )
    )
    return block(
      'Team optimize',
      time
        ? headed(
            after.total / time,
            `${compact.format(after.total)} in ${time} s, ran ${duration(seconds)}, ${ago(savedAt)}`,
            gain !== false &&
              chip(`${signed(gain)} on what was equipped`, {
                look: gain < 0 ? 'bad' : 'good',
              })
          )
        : headed(after.total, `Total, ${ago(savedAt)}`),
      sharesPart(after.members, before?.members, game, gender),
      short.length > 0 && el('div.chips', {}, short)
    )
  }
  const theorycrafted = () => {
    const { total, rotationTime, memberTotals, er, field, gear, savedAt } = kqm
    return block(
      'KQM Theorycrafting',
      headed(
        total / rotationTime,
        `${compact.format(total)} in ${rotationTime} s, ${ago(savedAt)}`
      ),
      sharesPart(memberTotals, undefined, game, gender, (key) => [
        gear?.[key]?.weapon &&
          weaponArt(
            { key: gear[key].weapon, refinement: gear[key].refinement },
            game,
            32
          ),
        Object.entries(gear?.[key]?.sets ?? {}).map((set) =>
          setArt(set, game, 32)
        ),
        er?.[key] && el('small', {}, `${Math.round(er[key])}% ER`),
        field?.[key] && el('small', {}, `${field[key].toFixed(1)} s on field`),
      ])
    )
  }
  return [teamOptimize?.after && optimized(), kqm && theorycrafted()]
}

const STANDARDS = {
  ...{ kqms: 'KQM Standards', good: 'Good', great: 'Great', top: 'Top' },
}
/** (in versions before those, by the number of rolls placed) */
const STANDARDS_BY_ROLLS = { 20: 'kqms', 25: 'good', 30: 'great', 40: 'top' }
const standardOf = (x) =>
  STANDARDS[x] ?? (typeof x === 'number' ? `Custom, ${x} rolls` : 'Custom')

/** What is chosen for a run, in words; the rest is under All data */
const CHOICES = {
  rotationTime: (x) => ['Rotation time', `${x} s`],
  energySource: (x) => [
    'Energy',
    x === 'manual' ? 'Entered by hand' : 'From the ER calculator',
  ],
  fullSearch: (x) => ['Full search', yes(x)],
  optimizeWeapons: (x) => ['Weapons too', yes(x)],
  useOtherChars: (x) => ["Others' artifacts", yes(x)],
  useExcludedArts: (x) => ['Excluded artifacts too', yes(x)],
  assumeMaxMain: (x) => ['Main stats as at the top level', yes(x)],
  excludedArts: (x) => ['Artifacts excluded', x || undefined],
  extraBuffsOff: (x) => ['Extra buffs', x ? 'Off' : 'On'],
  shareWeapons: (x) => ['Weapons shared', yes(x)],
  topN: (x) => ['Results kept', x],
  standard: (x) => ['Artifact standard', standardOf(x)],
  rolls: (x) => ['Artifact standard', standardOf(STANDARDS_BY_ROLLS[x] ?? x)],
  talents: (x) => ['Talents', x],
  refinement5: (x) => ['5★ refinement', `R${x}`],
  refinement4: (x) => ['4★ refinement', `R${x}`],
  refinementStandard5: (x) => ['5★ standard wish refinement', `R${x}`],
  refinementStandard4: (x) => ['4★ standard wish refinement', `R${x}`],
  refinementBp: (x) => ['Battle Pass refinement', `R${x}`],
}
function choicesPart(chosen, game) {
  const name = (key) =>
    game.characters[key]?.name ??
    game.weapons[key]?.name ??
    game.sets[key] ??
    key
  const list = (keys) =>
    keys?.length ? [keys].flat().map(name).join(', ') : undefined
  const each = (values, text) =>
    values &&
    Object.entries(values)
      .map(([key, value]) => [name(key), text(value)])
      .filter(([, said]) => said)
      .map((its) => its.join(' '))
      .join(', ')
  const { levelLow, levelHigh } = chosen
  return pairs([
    ...Object.entries(CHOICES)
      .filter(([key]) => chosen[key] !== undefined)
      .map(([key, say]) => say(chosen[key])),
    ['Artifact levels', levelHigh && `${levelLow} to ${levelHigh}`],
    ['On field', list(chosen.onField && [chosen.onField])],
    ['Builds kept', list(chosen.keep)],
    ['Characters left alone', list(chosen.excludedLocations)],
    [
      'Weapons excluded',
      chosen.excludedWeapons?.length &&
        counted(chosen.excludedWeapons.length, 'weapon'),
    ],
    [
      'Weapons added',
      chosen.includedWeapons?.length &&
        counted(chosen.includedWeapons.length, 'weapon'),
    ],
    ['Sets excluded', list(chosen.excludedSets)],
    ['Constellations', each(chosen.constellations, (n) => `C${n}`)],
    ['Refinements', each(chosen.refinements, (n) => `R${n}`)],
    [
      'Energy Recharge',
      each(chosen.energyRecharge, (n) => `${Math.round(n)}%`),
    ],
    ['Standards', each(chosen.memberStandards, standardOf)],
    [
      'Signature weapons',
      each(chosen.signature, (n) => (n ? `R${n}` : 'never')),
    ],
    // (one key each in older versions)
    [
      'Weapons locked',
      each(chosen.lockedWeapons, (its) =>
        [its]
          .flat()
          .map(
            (x) => name(x.key ?? x) + (x.refinement ? ` R${x.refinement}` : '')
          )
          .join(', ')
      ),
    ],
    ['Sets locked', each(chosen.lockedSets, list)],
    ['Burst every', each(chosen.burstEvery, (n) => (n ? `${n}` : 'never'))],
  ])
}
function settingsPart(team, settings, game) {
  const { kqm, ...teamOpt } = team?.teamOpt ?? {}
  return [
    Object.keys(teamOpt).length > 0 &&
      block('Team optimize', choicesPart(teamOpt, game)),
    kqm && block('KQM Theorycrafting', choicesPart(kqm, game)),
    settings &&
      folded(
        `What the site keeps in the browser, ${Object.keys(settings).length}`,
        pairs(Object.entries(settings))
      ),
  ]
}

const CLICK = /^click (\w+) “(.*?)”(?: in “(.*?)”)?(?: \((.*)\))?$/s
function stepsPart(steps, sentAt) {
  const before = (at) => {
    const seconds = Math.max(0, (new Date(sentAt) - new Date(at)) / 1000)
    const minutes = Math.floor(seconds / 60)
    return `−${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
  }
  return el(
    'ol.steps',
    {},
    steps.map(({ at, step }) => {
      const [, , label, where, state] = step.match(CLICK) ?? []
      const [, page] = step.match(/^page (.*)$/) ?? []
      return el(
        'li',
        { class: page !== undefined && 'to-page' },
        el('time', {}, before(at)),
        icon(page === undefined ? 'click' : 'page', 16),
        page === undefined
          ? el('span', {}, label ? spaced(label) : step)
          : el('span', {}, `Opened ${page}`),
        where && el('small', {}, `in ${where}`),
        state && chip(state)
      )
    }),
    el(
      'li.sent',
      {},
      el('time', {}, '0:00'),
      icon('feedback', 16),
      el('span', {}, 'Sent the message')
    )
  )
}

const errorsPart = (errors) =>
  errors.map(({ at, message, stack }) =>
    block(
      '',
      el('p.mono', {}, message),
      el('small', {}, clockOf(at)),
      stack && codeOf(stack)
    )
  )

function screenPart({ tabs, windows, pressed, on, text, scroll }) {
  const chips = (list) =>
    list?.length > 0 &&
    el(
      'span.chips',
      {},
      list.map((x) => chip(spaced(x)))
    )
  return [
    pairs([
      ['Open windows', chips(windows) || undefined],
      ['Tabs', chips(tabs) || undefined],
      ['Pressed', chips(pressed) || undefined],
      ['Switched on', chips(on) || undefined],
      ['Scrolled down', scroll && `${number(scroll)} px`],
    ]),
    text && block('Texts on the page', el('p.screen-text', {}, text)),
  ]
}

function devicePart(device, { browser, system }, page) {
  return pairs([
    ['Browser', `${browser} on ${system}`],
    ['Screen', device.screen],
    ['Window', page?.window],
    ['Language', page?.language],
    ['Processor cores', device.cores],
    ['Memory', device.memoryGB && `${device.memoryGB} GB`],
    ['Page memory', device.heapMB && `${device.heapMB} MB`],
    ['Graphics (WebGPU)', device.webgpu],
    ['Storage', device.storageMB && `${device.storageMB} MB`],
    ['Storage kept by the browser', yes(device.persisted)],
    ['Page open for', device.openMinutes && `${device.openMinutes} min`],
    ['Theme', device.theme],
    ['Touch points', device.touch],
    ['Less motion', device.reducedMotion && 'Yes'],
    ['Offline copy', device.offlineCache],
    ['A newer version was out', device.newerBuild],
    ['Names itself', device.browser],
  ])
}

function crashPart({ name, message, stack, componentStack }) {
  return [
    el('p.mono.bad', {}, `${name}: ${message}`),
    stack && block('Stack', codeOf(stack)),
    componentStack &&
      folded('Components it was in', codeOf(componentStack.trim())),
  ]
}

const partsOf = (item, details, game) => {
  const { app, crash, team, errors, steps, settings, view, device } = details
  const gender = app?.gender
  const members = team?.members.map(({ key }) => key) ?? []
  const { rotation, results } = team ?? {}
  return [
    crash && ['crash', 'Crash', () => crashPart(crash)],
    team && ['team', team.name || 'Team', () => teamPart(team, game, gender)],
    (rotation?.text || rotation?.kqm?.text || rotation?.draft) && [
      ...['rotation', 'Rotation'],
      () => rotationPart(rotation, members, game, gender),
    ],
    (results?.teamOptimize || results?.kqm) && [
      ...['results', 'Results'],
      () => resultsPart(results, team, game, gender),
    ],
    (team?.teamOpt || settings) && [
      ...['settings', 'Settings'],
      () => settingsPart(team, settings, game),
    ],
    steps?.length > 0 && [
      ...['steps', 'Steps'],
      () => stepsPart(steps, item.at),
      steps.length,
    ],
    errors?.length > 0 && [
      ...['errors', 'Errors'],
      () => errorsPart(errors),
      errors.length,
    ],
    view && ['screen', 'On screen', () => screenPart(view)],
    device && [
      'device',
      'Device',
      () => devicePart(device, item, details.page),
    ],
    [
      ...['all', 'All data'],
      () => {
        const text = JSON.stringify(details, null, 2)
        return [
          button({ icon: 'copy', text: 'Copy it all' }, () => copied(text)),
          codeOf(text),
        ]
      },
    ],
  ].filter(Boolean)
}

/** (what a version sends can have a shape this page does not know) */
function drawn(draw) {
  try {
    return draw()
  } catch (error) {
    console.error(error)
    return nothing(
      'errors',
      'This part could not be shown',
      'All of it is under All data.'
    )
  }
}

/** All that is known about a message beside its text; `details`: none for those of old versions */
export function reportOf(item, details, game) {
  if (!details)
    return [
      strip(item, undefined, game),
      el('p.note', {}, 'It came without page details.'),
    ]
  const parts = partsOf(item, details, game)
  const tabs = el('div.part-tabs')
  const part = el('div.part')
  const show = (chosen) => {
    fill(
      tabs,
      segmented(
        'Page details',
        parts.map(([value, text, , count]) => [value, text, count]),
        chosen,
        show,
        'tabs'
      )
    )
    fill(part, drawn(parts.find(([value]) => value === chosen)[2]))
  }
  show(parts[0][0])
  return [strip(item, details, game), tabs, part]
}
