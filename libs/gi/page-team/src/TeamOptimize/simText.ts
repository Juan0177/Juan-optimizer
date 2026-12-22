import type { TFunction } from 'i18next'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * The rotation parser's and the simulation's own messages (written in English where they are made)
 * in the site's language: each known shape has a translation key; anything else (a character
 * kit's technical note) is shown as it is.
 */
const patterns: {
  re: RegExp
  key: string
  english: string
  values: (m: RegExpMatchArray) => Record<string, string>
}[] = [
  {
    re: /^(.+): "(.+)" is not an action \(skipped\)$/,
    key: 'notAction',
    english: '{{who}}: "{{word}}" is not an action (skipped)',
    values: (m) => ({ who: m[1], word: m[2] }),
  },
  {
    re: /^(.+): "(.+)": spins and a finisher are Mavuika's Flamestrider Charged Attack only \(played as a Charged Attack\)$/,
    key: 'spinsOnlyMavuika',
    english:
      '{{who}}: "{{raw}}": spins and a finisher are Mavuika\'s Flamestrider Charged Attack only (played as a Charged Attack)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": 1 to (\d+) spins \(played as a Charged Attack\)$/,
    key: 'spinsRange',
    english:
      '{{who}}: "{{raw}}": 1 to {{most}} spins (played as a Charged Attack)',
    values: (m) => ({ who: m[1], raw: m[2], most: m[3] }),
  },
  {
    re: /^(.+): "(.+)": only Sandrone's Charged Attack has beams \(played as a plain Charged Attack\)$/,
    key: 'beamsOnlySandrone',
    english:
      '{{who}}: "{{raw}}": only Sandrone\'s Charged Attack has beams (played as a plain Charged Attack)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": 1 to (\d+) beams \(played as a plain Charged Attack\)$/,
    key: 'beamsRange',
    english:
      '{{who}}: "{{raw}}": 1 to {{most}} beams (played as a plain Charged Attack)',
    values: (m) => ({ who: m[1], raw: m[2], most: m[3] }),
  },
  {
    re: /^(.+): "(.+)": 1 to (\d+) times \(played once\)$/,
    key: 'repeatRange',
    english: '{{who}}: "{{raw}}": 1 to {{most}} times (played once)',
    values: (m) => ({ who: m[1], raw: m[2], most: m[3] }),
  },
  {
    re: /^(.+): "(.+)" is not a wait: write its length, as W1\.5 or W90f \(skipped\)$/,
    key: 'notWait',
    english:
      '{{who}}: "{{raw}}" is not a wait: write its length, as W1.5 or W90f (skipped)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^"(.+)": no team member with that name \(step skipped\)$/,
    key: 'noMember',
    english: '"{{word}}": no team member with that name (step skipped)',
    values: (m) => ({ word: m[1] }),
  },
  {
    re: /^(.+): no actions \(step skipped\)$/,
    key: 'noActions',
    english: '{{who}}: no actions (step skipped)',
    values: (m) => ({ who: m[1] }),
  },
  {
    re: /^(.+): no kit model yet \(their actions were skipped\)$/,
    key: 'noKit',
    english: '{{who}}: no kit model yet (their actions were skipped)',
    values: (m) => ({ who: m[1] }),
  },
  {
    re: /^(.+): "(.+)": nothing before "\/" \(skipped\)$/,
    key: 'nothingBeforeSlash',
    english: '{{who}}: "{{raw}}": nothing before "/" (skipped)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": no "\)" closes it \(skipped\)$/,
    key: 'noCloseParen',
    english: '{{who}}: "{{raw}}": no ")" closes it (skipped)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "\[" with no "\]" to close it \(skipped\)$/,
    key: 'noCloseBracket',
    english: '{{who}}: "[" with no "]" to close it (skipped)',
    values: (m) => ({ who: m[1] }),
  },
  {
    re: /^(.+): "(.+)": too many brackets inside each other \(skipped\)$/,
    key: 'tooDeep',
    english:
      '{{who}}: "{{raw}}": too many brackets inside each other (skipped)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": a ternary starts with the Skill or Burst it waits for, written with "\?", as "\[Q\? E : N2\]" \(played without its ":" part\)$/,
    key: 'ternaryLead',
    english:
      '{{who}}: "{{raw}}": a ternary starts with the Skill or Burst it waits for, written with "?", as "[Q? E : N2]" (played without its ":" part)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": its fallback is after ":" \("\/…" left out\)$/,
    key: 'ternaryFallback',
    english: '{{who}}: "{{raw}}": its fallback is after ":" ("/…" left out)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": no action after "\/" \(skipped\)$/,
    key: 'nothingAfterSlash',
    english: '{{who}}: "{{raw}}": no action after "/" (skipped)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": one fallback after "\/" \(the rest left out\)$/,
    key: 'oneFallback',
    english: '{{who}}: "{{raw}}": one fallback after "/" (the rest left out)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": its fallback is the same action \(played as (.+)\)$/,
    key: 'sameFallback',
    english:
      '{{who}}: "{{raw}}": its fallback is the same action (played as {{played}})',
    values: (m) => ({ who: m[1], raw: m[2], played: m[3] }),
  },
  {
    re: /^(.+): "(.+)": a dash or jump cancels it, as "CA\[cancel\] D" \(played as a plain Charged Attack\)$/,
    key: 'cancelNeedsDash',
    english:
      '{{who}}: "{{raw}}": a dash or jump cancels it, as "CA[cancel] D" (played as a plain Charged Attack)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": "\/" gives one Skill or Burst a fallback, as "Q\/N2" or "EQ\/EN2" \(played as (.+)\)$/,
    key: 'slashOneAction',
    english:
      '{{who}}: "{{raw}}": "/" gives one Skill or Burst a fallback, as "Q/N2" or "EQ/EN2" (played as {{played}})',
    values: (m) => ({ who: m[1], raw: m[2], played: m[3] }),
  },
  {
    re: /^(.+): "(.+)": nothing to repeat \(left out\)$/,
    key: 'nothingToRepeat',
    english: '{{who}}: "{{raw}}": nothing to repeat (left out)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": at most (\d+) actions in one step \(played once\)$/,
    key: 'stepTooLong',
    english:
      '{{who}}: "{{raw}}": at most {{most}} actions in one step (played once)',
    values: (m) => ({ who: m[1], raw: m[2], most: m[3] }),
  },
  {
    re: /^(.+): "(.+)": a group starts with the Skill or Burst it waits for, as "\[Q E E E\]\?" \(played as written\)$/,
    key: 'groupLead',
    english:
      '{{who}}: "{{raw}}": a group starts with the Skill or Burst it waits for, as "[Q E E E]?" (played as written)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": at most (\d+) s \(played as (.+)\)$/,
    key: 'waitTooLong',
    english: '{{who}}: "{{raw}}": at most {{most}} s (played as {{played}})',
    values: (m) => ({ who: m[1], raw: m[2], most: m[3], played: m[4] }),
  },
  {
    re: /^(.+): "(.+)": at most (\d+) metres \(played as (.+)\)$/,
    key: 'moveTooFar',
    english:
      '{{who}}: "{{raw}}": at most {{most}} metres (played as {{played}})',
    values: (m) => ({ who: m[1], raw: m[2], most: m[3], played: m[4] }),
  },
  {
    re: /^(.+): "(.+)": one "\?" or "!" \(played without them\)$/,
    key: 'oneMarkNone',
    english: '{{who}}: "{{raw}}": one "?" or "!" (played without them)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": one "\?" or "!" \(played as (.+)\)$/,
    key: 'oneMark',
    english: '{{who}}: "{{raw}}": one "?" or "!" (played as {{played}})',
    values: (m) => ({ who: m[1], raw: m[2], played: m[3] }),
  },
  {
    re: /^(.+): "(.+)": only a Skill, Burst or dash is left out when not ready \(played without "\?"\)$/,
    key: 'readyOnly',
    english:
      '{{who}}: "{{raw}}": only a Skill, Burst or dash is left out when not ready (played without "?")',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": "!" is a Skill's, one a Sacrificial weapon resets \(played without it\)$/,
    key: 'resetSkillOnly',
    english:
      '{{who}}: "{{raw}}": "!" is a Skill\'s, one a Sacrificial weapon resets (played without it)',
    values: (m) => ({ who: m[1], raw: m[2] }),
  },
  {
    re: /^(.+): "(.+)": (.+) is not one of its settings \(played without it\)$/,
    key: 'notSetting',
    english:
      '{{who}}: "{{raw}}": {{setting}} is not one of its settings (played without it)',
    values: (m) => ({ who: m[1], raw: m[2], setting: m[3] }),
  },
  {
    re: /^(\S+)'s (.+) was left out when it was not ready\.$/,
    key: 'leftOut',
    english: "{{who}}'s {{action}} was left out when it was not ready.",
    values: (m) => ({ who: m[1], action: m[2] }),
  },
  {
    re: /^(.+): (.+) could not become ready within 30 seconds\.$/,
    key: 'neverReady',
    english: '{{who}}: {{action}} could not become ready within 30 seconds.',
    values: (m) => ({ who: m[1], action: m[2] }),
  },
  {
    re: /^Waited ([\d.]+) s before swapping from (\S+) to (\S+)\.$/,
    key: 'waitedSwap',
    english: 'Waited {{seconds}} s before swapping from {{from}} to {{to}}.',
    values: (m) => ({ seconds: m[1], from: m[2], to: m[3] }),
  },
  {
    re: /^Waited ([\d.]+) s for (\S+)'s (.+)\.$/,
    key: 'waitedFor',
    english: "Waited {{seconds}} s for {{who}}'s {{action}}.",
    values: (m) => ({ seconds: m[1], who: m[2], action: m[3] }),
  },
  {
    re: /^(.+): a Charged Attack needs a Normal Attack right before it \("N1 CA"\)$/,
    key: 'chargeNeedsNormal',
    english:
      '{{who}}: a Charged Attack needs a Normal Attack right before it ("N1 CA")',
    values: (m) => ({ who: m[1] }),
  },
  {
    re: /^(.+): a Charged Attack can't follow a Normal Attack string's last hit or a special attack \(N1 goes between them\)$/,
    key: 'chargeAfterLastHit',
    english:
      "{{who}}: a Charged Attack can't follow a Normal Attack string's last hit or a special attack (N1 goes between them)",
    values: (m) => ({ who: m[1] }),
  },
]

/** One message in the site's language (see `patterns`) */
export function simText(t: TFunction, text: string, language = 'en'): string {
  for (const { re, key, english, values } of patterns) {
    const m = text.match(re)
    if (!m) continue
    const v = values(m)
    // decimals as the site writes them ("2,5 s" in Italian)
    if (v['seconds'] !== undefined)
      v['seconds'] = Number(v['seconds']).toLocaleString(language, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })
    return t(`page_team:teamOpt.sim.${key}`, {
      defaultValue: english,
      ...v,
    }) as string
  }
  return text
}

/** `simText` for a component */
export function useSimText() {
  const { t, i18n } = useTranslation('page_team')
  return useCallback(
    (text: string) => simText(t, text, i18n?.language),
    [t, i18n?.language]
  )
}

/** A timeline step's action words: the simulation's automatic "Entry" step in the site's language */
export function stepText(t: TFunction, text: string): string {
  return text === 'Entry'
    ? (t('page_team:teamOpt.sim.entry', { defaultValue: 'Entry' }) as string)
    : text
}
