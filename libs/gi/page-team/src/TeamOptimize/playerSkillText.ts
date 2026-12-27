import type {
  PlayerSkill,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TFunction } from 'i18next'

/** A player skill's name */
export function playerSkillLabel(t: TFunction, skill: PlayerSkill) {
  return skill === 'pro'
    ? t('teamOpt.timing.skillPro', 'Pro')
    : skill === 'normal'
      ? t('teamOpt.timing.skillNormal', 'Normal')
      : t('teamOpt.timing.skillCasual', 'Casual')
}

/** How a player skill presses a rotation's buttons */
export function playerSkillHow(t: TFunction, skill: PlayerSkill) {
  return skill === 'pro'
    ? t(
        'teamOpt.timing.skillProTip',
        'Every input on its earliest frame, as theorycrafting counts it'
      )
    : skill === 'normal'
      ? t(
          'teamOpt.timing.skillNormalHow',
          'Practised: a few frames late where a press can come too early or cut an attack off'
        )
      : t(
          'teamOpt.timing.skillCasualHow',
          'Relaxed: later again, most of all going back and forth between two buttons'
        )
}

/** …and how much longer that makes most rotations, where there is none to tell it by */
export const playerSkillNote = (t: TFunction, skill: PlayerSkill) =>
  skill === 'pro'
    ? playerSkillHow(t, skill)
    : `${playerSkillHow(t, skill)}. ${t('teamOpt.timing.skillUsually', {
        defaultValue: 'Usually about {{percent}}% longer',
        percent: skill === 'normal' ? 6 : 11,
      })}`

/** How late an action or a swap was pressed, and why; undefined when it was in time */
export function lateText(
  t: TFunction,
  {
    late = 0,
    press,
    held = 0,
  }: Pick<SimulationResult['actions'][number], 'late' | 'press' | 'held'>
) {
  const frames = late - held
  const why =
    press === 'timed'
      ? t(
          'teamOpt.frames.late.timed',
          'too early would cut short what comes before it'
        )
      : press === 'weaved'
        ? t(
            'teamOpt.frames.late.weaved',
            'going back and forth between two buttons'
          )
        : press === 'arriving'
          ? t(
              'teamOpt.frames.late.arriving',
              'the hand is still on its way from the party buttons'
            )
          : t(
              'teamOpt.frames.late.tapped',
              'pressed again until the game takes it'
            )
  return (
    [
      frames > 0 &&
        t('teamOpt.frames.late.by', {
          defaultValue: 'Pressed {{frames}} f late: {{why}}',
          frames,
          why,
        }),
      held > 0 &&
        t('teamOpt.frames.late.held', {
          defaultValue: 'Held {{frames}} f longer than needed',
          frames: held,
        }),
    ]
      .filter(Boolean)
      .join('. ') || undefined
  )
}

type LeftOut = NonNullable<SimulationResult['leftOut']>[number]

/** What a member left out in one time on the field, for coming too late */
export const leftOutText = (
  t: TFunction,
  { characterKey, stance, actions }: LeftOut,
  name: (key: CharacterKey) => string
) => {
  const what = {
    name: name(characterKey),
    actions: actions.map((a) => a.text).join(' '),
  }
  return stance
    ? t('teamOpt.frames.leftOut', {
        defaultValue: '{{name}}: {{actions}} skipped, {{stance}} ends first',
        ...what,
        stance,
      })
    : t('teamOpt.frames.leftOutLate', {
        defaultValue: '{{name}}: {{actions}} skipped, too late',
        ...what,
      })
}

/** What a rotation played leaves out for coming too late: how many actions, and its runs of them */
export function leftOutRuns(sim: SimulationResult | undefined) {
  const places = new Set<string>()
  const runs = new Map<string, LeftOut>()
  for (const run of sim?.leftOut ?? []) {
    const at = run.actions.map((a) => `${a.openerIndex} ${a.index}`)
    for (const place of at) places.add(place)
    runs.set(at.join(), run)
  }
  return { count: places.size, runs: [...runs.values()] }
}

export const leftOutTitle = (t: TFunction, count: number) =>
  t('teamOpt.frames.leftOutCount', {
    defaultValue_one: '{{count}} action doesn’t fit',
    defaultValue_other: '{{count}} actions don’t fit',
    count,
  })

/** …in short, by member: "Hu Tao J N1, N2 CA; Xiao J HP" */
export function leftOutSummary(
  runs: readonly LeftOut[],
  name: (key: CharacterKey) => string
) {
  const members = new Map<CharacterKey, string[]>()
  for (const { characterKey, actions } of runs)
    members.set(characterKey, [
      ...(members.get(characterKey) ?? []),
      actions.map((a) => a.text).join(' '),
    ])
  return [...members]
    .map(([key, texts]) => `${name(key)} ${texts.join(', ')}`)
    .join('; ')
}
