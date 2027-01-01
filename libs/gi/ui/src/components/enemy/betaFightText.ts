import type {
  FightEvent,
  FightNote,
  FightPart,
  FightSegment,
} from '@genshin-optimizer/engine/fight'
import { betaKits } from '@genshin-optimizer/engine/formulas'
import type { TFunction } from 'i18next'
import { siteLanguage } from '../../util/siteNumber'
import { formatDuration } from './fightTime'

const pct = (v: number) => `${Math.round(v * 100)}%`
// juanlab: with the site's decimal separator (9,5 in Italian)
const hpOf = (event: FightEvent) =>
  (Math.abs(event.hp) * 100).toLocaleString(siteLanguage(), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })

const summonsOf = (
  t: TFunction,
  { count, defeatedAt }: Extract<FightPart, { key: 'summon' }>
) => ({
  count,
  defeated: defeatedAt.length,
  times: defeatedAt.map((at) => formatDuration(t, at)).join(', '),
})

function part(t: TFunction, part: FightPart): string | undefined {
  switch (part.key) {
    case 'summon':
      if (!part.defeatedAt.length)
        return t('enemyEditor.fight.summonKept', {
          defaultValue:
            'Geovishaps from its scales (20% of its Max HP each): none defeated before its Primordial Shower makes it self-destruct. The team stays on the boss, all its RES +200% while one is up',
        })
      return part.hp
        ? t('enemyEditor.fight.summon', {
            defaultValue:
              'Geovishaps from its scales (20% of its Max HP each): {{defeated}} of {{count}} defeated in time, at {{times}}. After an Enlightened character’s hit with Grand Accord (half its HP off, −50% RES), each takes 12% off the boss: {{hp}} of its HP in all',
            ...summonsOf(t, part),
            hp: pct(part.hp),
          })
        : t('enemyEditor.fight.summonPlain', {
            defaultValue:
              'Geovishaps from its scales (20% of its Max HP each): {{defeated}} of {{count}} defeated in time, at {{times}}, without Grand Accord: nothing off the boss’s HP',
            ...summonsOf(t, part),
          })
    case 'showers':
      if (!part.count) return ''
      return part.shielded
        ? t('enemyEditor.fight.showers', {
            defaultValue:
              '{{count}} Primordial Showers, {{shielded}} into a shield ({{geoElectro}} Geo or Electro: 12% of its HP each, others 4%), each then 6 s at −30% RES: {{hp}} of its HP in all',
            count: part.count,
            shielded: part.shielded,
            geoElectro: part.geoElectro,
            hp: pct(part.hp),
          })
        : t('enemyEditor.fight.showersPlain', {
            defaultValue: '{{count}} Primordial Showers, none into a shield',
            count: part.count,
          })
    case 'layers':
      return part.count
        ? [
            t('enemyEditor.fight.layers', {
              defaultValue:
                '{{count}} Lifeflare states ({{time}} in all, +40% RES): {{broken}} of {{gained}} layers of 4.5% of its HP broken; setting them up and losing them costs it {{hp}} of its HP',
              count: part.count,
              time: formatDuration(t, part.seconds),
              broken: part.broken,
              gained: part.gained,
              hp: pct(part.hp),
            }),
            part.radiance
              ? t('enemyEditor.fight.layersRadiance', {
                  defaultValue:
                    ' (2 layers fewer in {{count}} of them, under Radiance: Stellar Glimmer)',
                  count: part.radiance,
                })
              : '',
          ].join('')
        : ''
    case 'layerHeals':
      return t('enemyEditor.fight.layerHeals', {
        defaultValue:
          'It heals {{hp}} of its HP back in them: {{hits}} attacks that land (3% each, a third of it under Radiance: Stellar Glimmer), {{finishers}} finishers (15%), never past its HP before',
        hp: pct(part.hitHp + part.finisherHp),
        hits: part.hits,
        finishers: part.finishers,
      })
    default:
      return undefined
  }
}

const notes = (t: TFunction): Partial<Record<FightNote, string>> => ({
  attacksEstimated: t(
    'enemyEditor.fight.note.attacksEstimated',
    'When its scales and Primordial Showers come is an estimate, a few seconds off at times (it also depends on how far the team stands)'
  ),
  accordAssumed: t(
    'enemyEditor.fight.note.accordAssumed',
    'No written rotation: Grand Accord taken to be up 3 s after a Geovishap appears'
  ),
  noAccord: t(
    'enemyEditor.fight.note.noAccord',
    'No Grand Accord hit on a Geovishap in time: it keeps its full HP and RES'
  ),
  shieldAssumed: t(
    'enemyEditor.fight.note.shieldAssumed',
    'No written rotation: a member’s shield taken to be up throughout'
  ),
  noShield: t(
    'enemyEditor.fight.note.noShield',
    'A Primordial Shower without a shield up takes nothing off it'
  ),
  hitsAssumed: t(
    'enemyEditor.fight.note.hitsAssumed',
    'How many of its attacks land in each Lifeflare state is assumed (none on a shielded team). Set your own in the enemy box.'
  ),
  finisherEstimated: t(
    'enemyEditor.fight.note.finisherEstimated',
    'How long its finisher takes (4 s) is an estimate'
  ),
  playSet: t(
    'enemyEditor.fight.note.playSet',
    'Its mechanics played as set in the enemy box'
  ),
})

function state(t: TFunction, state: FightSegment['state']): string | undefined {
  switch (state) {
    case 'summoned':
      return t('enemy.fight.summoned', 'On its Geovishap')
    case 'summonRevealed':
      return t(
        'enemy.fight.summonRevealed',
        'On its Geovishap, hit with Grand Accord (−50% RES)'
      )
    case 'layered':
      return t('enemy.fight.layered', 'Lifeflare: Tenacity (its layers up)')
    default:
      return undefined
  }
}

function event(t: TFunction, event: FightEvent): string | undefined {
  const hp = hpOf(event)
  switch (event.kind) {
    case 'summonDefeated':
      return t('enemy.fight.summonDefeatedAt', {
        defaultValue: 'Its Geovishap defeated: −{{hp}}% of its HP',
        hp,
      })
    case 'showerShield':
      return t('enemy.fight.showerShieldAt', {
        defaultValue:
          'Its Primordial Shower into a shield: −{{hp}}% of its HP, its RES down',
        hp,
      })
    case 'layersCost':
      return t('enemy.fight.layersCostAt', {
        defaultValue: 'It sets up its layers: −{{hp}}% of its HP',
        hp,
      })
    case 'layerBroken':
      return t('enemy.fight.layerBrokenAt', {
        defaultValue: 'A layer broken: −{{hp}}% of its HP',
        hp,
      })
    case 'hitHeal':
      return t('enemy.fight.hitHealAt', {
        defaultValue: 'Its attack lands: +{{hp}}% of its HP back',
        hp,
      })
    case 'finisherHeal':
      return t('enemy.fight.finisherHealAt', {
        defaultValue: 'Its finisher: +{{hp}}% of its HP back',
        hp,
      })
    default:
      return undefined
  }
}

function meter(t: TFunction, key: string | undefined): string | undefined {
  if (key === 'summonHp')
    return t('enemy.fight.summonHp', 'Geovishap’s HP, in %')
  if (key === 'layers') return t('enemy.fight.layers', 'Lifeflare layers')
  return undefined
}

/** A boss's mechanics in a few words */
function line(t: TFunction, part: FightPart): string | undefined {
  if (part.key === 'summon')
    return !part.defeatedAt.length
      ? t('enemy.summonKeptLine', 'No Geovishap defeated in time')
      : part.count === 1
        ? t('enemy.summonLine', {
            defaultValue: 'Its Geovishap defeated at {{time}}',
            time: formatDuration(t, part.defeatedAt[0]),
          })
        : t('enemy.summonsLine', {
            defaultValue:
              '{{defeated}} of {{count}} Geovishaps defeated in time',
            ...summonsOf(t, part),
          })
  if (part.key === 'layers')
    return part.count
      ? t('enemy.layersLine', {
          defaultValue: '{{broken}} of {{gained}} layers broken',
          broken: part.broken,
          gained: part.gained,
        })
      : t('enemy.layersNoneLine', 'Defeated before its layers')
  return undefined
}

/**
 * How the beta season's own bosses' fights are told (absent in the released build: these name what
 * is not out yet). Each: undefined for what it does not tell
 */
export const betaFightText = betaKits
  ? {
      part,
      notes,
      state,
      event,
      meter,
      line,
      scope: (t: TFunction) =>
        t(
          'enemy.mechanicsScopeBeta',
          'The mechanics of the Primo Geovishap and the Immortal Construct are modelled too.'
        ),
    }
  : undefined
