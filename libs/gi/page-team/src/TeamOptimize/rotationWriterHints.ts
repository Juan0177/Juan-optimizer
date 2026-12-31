import { holdsSkill } from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { kitModels, skillSetsForesight } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharWeaponType } from '@genshin-optimizer/gi/stats'
import type { TFunction } from 'i18next'

export interface WriterQuickToken {
  text: string
  key: string
  label: string
  caption?: string
  /** Set on kit-specific chips so the UI can colour their dot by the member's lane */
  characterKey?: CharacterKey
}

export interface WriterSyntaxRow {
  code: string
  meaning: string
  characterKey?: CharacterKey
}

/** Characters whose rotations commonly use plunges (or enable team plunges) */
const PLUNGE_MEMBERS = new Set<CharacterKey>([
  'Xianyun',
  'Xiao',
  'Gaming',
  'Varesa',
  'KaedeharaKazuha',
  'Venti',
  'Diluc',
  'Albedo',
  'Alhaitham',
])

/** Bow characters whose rotations frequently include charged aimed shots (weakspot chip) */
const AIMED_BOW_CARRIES = new Set<CharacterKey>(['Lyney', 'Ganyu', 'Tighnari'])

function teamCapabilities(
  members: readonly { characterKey: CharacterKey }[],
  names: readonly RotationMember[]
) {
  const keys = members.map((m) => m.characterKey)
  const has = (k: CharacterKey) => keys.includes(k)
  const nameOf = (k: CharacterKey) =>
    names.find((n) => n.characterKey === k)?.name ?? k
  const holdMembers = keys.filter((k) => holdsSkill(k))
  const entryMembers = keys.filter((k) => !!kitModels[k]?.onSwapIn)
  const plungeMembers = keys.filter(
    (k) => PLUNGE_MEMBERS.has(k) || !!kitModels[k]?.plungeHeights
  )
  const plungeHeightMembers = keys.filter((k) => !!kitModels[k]?.plungeHeights)
  const bowMembers = keys.filter((k) => getCharWeaponType(k) === 'bow')
  const aimedBowMembers = keys.filter((k) => AIMED_BOW_CARRIES.has(k))
  const foresightMember = keys.find(skillSetsForesight)
  return {
    keys,
    foresightMember,
    has,
    nameOf,
    holdMembers,
    entryMembers,
    plungeMembers,
    plungeHeightMembers,
    bowMembers,
    aimedBowMembers,
  }
}

const foresightMeaning = (t: TFunction, name: string) =>
  t('teamOpt.writer.syntax.foresight', {
    defaultValue:
      '{{name}}: from this Skill on, each stone’s buff comes in this order (DMG, CRIT Rate, ER by default; any left out follow). E[foresight=average] gives a third of a stack of each per stone instead',
    name,
  })

/**
 * Quick-insert action chips and tooltips tailored to the characters currently in the team:
 * omits irrelevant chips (like `hE`, `P`, `entry`) when nobody on the team uses them, keeps
 * tooltips focused on this team, and surfaces kit-specific syntax chips for teammates that have them.
 */
export function teamQuickTokens(
  members: readonly { characterKey: CharacterKey }[],
  names: readonly RotationMember[],
  t: TFunction,
  constellations?: Partial<Record<CharacterKey, number>>
): WriterQuickToken[] {
  const {
    has,
    nameOf,
    holdMembers,
    entryMembers,
    plungeMembers,
    plungeHeightMembers,
    aimedBowMembers,
    foresightMember,
  } = teamCapabilities(members, names)
  const sandroneC1 = (constellations?.Sandrone ?? 0) >= 1

  const tokens: WriterQuickToken[] = [
    {
      text: 'E',
      key: 'skill',
      label: holdMembers.length
        ? t(
            'teamOpt.writer.token.skill',
            'Elemental Skill (tap) · E? casts only when ready, E?/N2 uses a fallback'
          )
        : t(
            'teamOpt.writer.token.skillOnly',
            'Elemental Skill · E? casts only when ready, E?/N2 uses a fallback'
          ),
    },
  ]

  if (holdMembers.length) {
    const parts = [
      t('teamOpt.writer.token.holdTeam', {
        defaultValue: 'Elemental Skill (hold): {{names}}',
        names: holdMembers.map(nameOf).join(', '),
      }),
    ]
    if (has('Beidou'))
      parts.push(
        t(
          'teamOpt.writer.token.holdBeidou',
          'Beidou: 2 Polaris stacks, hE[stacks=1] for 1'
        )
      )
    tokens.push({ text: 'hE', key: 'hold', label: parts.join(' · ') })
  }

  tokens.push(
    {
      text: 'Q',
      key: 'burst',
      label: t(
        'teamOpt.writer.token.burst',
        'Elemental Burst · Q? casts only when ready, Q?/N4 uses a fallback, [Q E]?/[N3 N3] a group'
      ),
    },
    {
      text: 'N3',
      key: 'normal',
      label: t('teamOpt.writer.token.normal', 'Normal attacks: N1 to N6 hits'),
    }
  )

  const caNotes: string[] = []
  if (has('Sandrone'))
    caNotes.push(
      sandroneC1
        ? t(
            'teamOpt.writer.token.caSandroneC1',
            'Sandrone (C1+): plain CA stays 3 beams; write CA[beams=6] for full C1 charge (1 to 6)'
          )
        : t(
            'teamOpt.writer.token.caSandrone',
            'Sandrone: 3 condensed beams, CA[beams=2] for 2 (up to 6 from C1)'
          )
    )
  if (has('Mavuika'))
    caNotes.push(
      t(
        'teamOpt.writer.token.caMavuika',
        'Mavuika: C3F spins 3 times then finisher; C2D spins 2 times then dash'
      )
    )
  if (has('Ganyu'))
    caNotes.push(
      t(
        'teamOpt.writer.token.caGanyu',
        'Ganyu: CA[ground] shoots the Frostflake Arrow at the ground, so only its bloom hits'
      )
    )
  if (has('Arlecchino'))
    caNotes.push(
      t(
        'teamOpt.writer.token.caArlecchino',
        'Arlecchino: CA[cancel] D absorbs the Blood-Debt Directive without landing the hit'
      )
    )
  if (has('Chasca'))
    caNotes.push(
      t(
        'teamOpt.writer.token.caChasca',
        'Chasca: CA[bullets=4] fires after 4 bullets (6 by default)'
      )
    )
  if (has('Mitya'))
    caNotes.push(
      t(
        'teamOpt.writer.token.caMitya',
        'Mitya: CA[beacons=2] D dashes out of Gradient Detonation once 2 Gradient Beacons are spent (all by default)'
      )
    )
  if (aimedBowMembers.length)
    caNotes.push(
      t('teamOpt.writer.token.caWeakspot', {
        defaultValue:
          '{{names}}: CA[weakspot] counts an aimed weakspot hit (triggers Prototype Crescent)',
        names: aimedBowMembers.map(nameOf).join(', '),
      })
    )
  const caBase = t('teamOpt.writer.token.chargedBase', 'Charged Attack')
  tokens.push({
    text: 'CA',
    key: 'charged',
    label: caNotes.length ? `${caBase} (${caNotes.join('; ')})` : caBase,
  })

  if (plungeMembers.length) {
    tokens.push({
      text: 'P',
      key: 'plunge',
      label: plungeHeightMembers.length
        ? t('teamOpt.writer.token.plungeHeights', {
            defaultValue:
              'Plunging Attack ({{names}}: HP high plunge, LP low plunge, HP[collision] adds collision hit)',
            names: plungeHeightMembers.map(nameOf).join(', '),
          })
        : t('teamOpt.writer.token.plungeSimple', 'Plunging Attack'),
    })
  }

  tokens.push(
    {
      text: 'D',
      key: 'dash',
      label: has('Wanderer')
        ? t(
            'teamOpt.writer.token.dashWanderer',
            'Dash (Wanderer: D?/CA dashes only with Descent, otherwise CA)'
          )
        : t('teamOpt.writer.token.dash', 'Dash'),
    },
    {
      text: 'J',
      key: 'jump',
      label: t('teamOpt.writer.token.jump', 'Jump'),
    },
    {
      text: 'W1',
      key: 'wait',
      caption: t('teamOpt.writer.token.waitCaption', 'W1 wait'),
      label: t(
        'teamOpt.writer.token.waitString',
        'Wait: W1.5 is 1.5 s, W90f is 90 frames. The Normal Attack string goes on after it: N2 W0.3 N2 plays N3 and N4'
      ),
    },
    {
      text: 'WK',
      key: 'walk',
      caption: t('teamOpt.writer.token.walkCaption', 'WK walk'),
      label: [
        t(
          'teamOpt.writer.token.walk',
          'Walk: WK is 1 frame, WK11f is 11 frames. It ends the Normal Attack string, so the next one starts again at N1: N2 WK N2 plays N1 N2 twice'
        ),
        ...(has('Tartaglia')
          ? [
              t(
                'teamOpt.writer.token.walkTartaglia',
                'Tartaglia: his next Skill is his walking one'
              ),
            ]
          : []),
      ].join(' · '),
    }
  )

  if (entryMembers.length) {
    tokens.push({
      text: 'entry',
      key: 'swap',
      label: t('teamOpt.writer.token.swapTeam', {
        defaultValue:
          'Swap in only: {{names}} swap-in effect (a name alone mid-rotation is the same)',
        names: entryMembers.map(nameOf).join(', '),
      }),
    })
  }

  // Kit-specific shortcuts for characters actually in this team
  if (has('YumemizukiMizuki'))
    tokens.push({
      text: 'W0.8 OUT0.8',
      key: 'mizukiOutOfRange',
      characterKey: 'YumemizukiMizuki',
      caption: t(
        'teamOpt.writer.token.mizukiOutOfRange',
        'Mizuki out of range'
      ),
      label: t(
        'teamOpt.writer.token.mizukiOutOfRangeTip',
        'Insert after Mizuki’s Skill (E). Wait 0.8 s, then spend 0.8 s outside cloud range to delay the next cloud. Adjust the times to fit your rotation.'
      ),
    })
  if (has('Xiao'))
    tokens.push({
      text: '12[J HP[collision]]',
      key: 'xiaoPlunges',
      characterKey: 'Xiao',
      caption: t('teamOpt.writer.token.xiaoPlunges', 'Xiao jump-plunges'),
      label: t(
        'teamOpt.writer.token.xiaoPlungesTip',
        'Insert after Xiao’s Q: jump, then high plunge (J HP), 12 times. 12 fit in Bane of All Evil’s 15 s. Every plunge needs its J. [collision] adds the hit on the way down.'
      ),
    })
  if (has('Gaming'))
    tokens.push({
      text: '8[E P[man_chai_delay=40]]',
      key: 'gamingPlunges',
      characterKey: 'Gaming',
      caption: t('teamOpt.writer.token.gamingPlunges', 'Gaming E-plunges'),
      label: t(
        'teamOpt.writer.token.gamingPlungesTip',
        'Insert after Gaming’s Q: 8 E-plunges. [man_chai_delay=40]: Suanni Man Chai comes back 40 frames after each plunge hits (92 by default) and resets the Skill’s cooldown, so a quicker return fits more plunges in Wushou Stance. He only comes while Gaming’s HP is above 50%.'
      ),
    })
  if (has('Fischl'))
    tokens.push({
      text: 'E[recast]',
      key: 'fischlRecast',
      characterKey: 'Fischl',
      label: t(
        'teamOpt.writer.syntax.fischlRecast',
        'Fischl: call the Oz out back to her side (the Burst’s Oz too) instead of summoning a new one; a plain E waits for him to leave'
      ),
    })
  if (foresightMember)
    tokens.push({
      text: 'E[foresight=crit,er]',
      key: 'foresight',
      characterKey: foresightMember,
      label: foresightMeaning(t, nameOf(foresightMember)),
    })
  if (has('Beidou'))
    tokens.push({
      text: 'hE[stacks=1]',
      key: 'beidouStacks',
      characterKey: 'Beidou',
      label: t(
        'teamOpt.writer.syntax.stacks',
        'Beidou: hold for 1 Polaris stack (0.8 s each; hE alone holds for 2, the maximum bonus)'
      ),
    })
  if (has('TravelerHydro'))
    tokens.push({
      text: 'D[pickup=2]',
      key: 'hydroTravelerPickup',
      characterKey: 'TravelerHydro',
      label: t(
        'teamOpt.writer.syntax.pickup',
        'Hydro Traveler: the dash picks up 2 Sourcewater Droplets (up to 4; a plain D picks up none)'
      ),
    })
  if (has('Sandrone'))
    tokens.push({
      text: sandroneC1 ? 'CA[beams=6]' : 'CA[beams=2]',
      key: 'sandroneBeams',
      characterKey: 'Sandrone',
      label: sandroneC1
        ? t(
            'teamOpt.writer.syntax.beamsC1',
            'Sandrone (C1+): full 6-beam charge (plain CA stays 3 beams; write CA[beams=1] to CA[beams=6])'
          )
        : t(
            'teamOpt.writer.syntax.beams',
            'Sandrone: release after 2 condensed beams (3 by default, up to 6 from C1)'
          ),
    })
  if (has('Ganyu'))
    tokens.push({
      text: 'CA[ground]',
      key: 'ganyuGround',
      characterKey: 'Ganyu',
      label: t(
        'teamOpt.writer.syntax.ground',
        'Ganyu: shoot the Frostflake Arrow at the ground next to the opponent. The arrow misses and only its bloom hits, so the arrow’s Cryo leaves the aura alone (Melt teams)'
      ),
    })
  if (has('Arlecchino'))
    tokens.push({
      text: 'CA[cancel] D',
      key: 'arlecchinoCancel',
      characterKey: 'Arlecchino',
      label: t(
        'teamOpt.writer.syntax.cancel',
        'Arlecchino: cancel the Charged Attack with a dash or jump before it hits. She still absorbs the Blood-Debt Directive (Bond of Life, C2’s Bloodfire), without using up the aura for Melt'
      ),
    })
  if (has('Chasca'))
    tokens.push({
      text: 'CA[bullets=4]',
      key: 'chascaBullets',
      characterKey: 'Chasca',
      label: t(
        'teamOpt.writer.syntax.bullets',
        'Chasca: fire after loading 4 bullets (6 by default)'
      ),
    })
  if (has('Mitya'))
    tokens.push({
      text: 'CA[beacons=2] D',
      key: 'mityaBeacons',
      characterKey: 'Mitya',
      label: t(
        'teamOpt.writer.syntax.beacons',
        'Mitya: hold Gradient Detonation until 2 Gradient Beacons are spent, then dash or jump. The others stay, and there is no finishing strike'
      ),
    })
  if (has('Mavuika'))
    tokens.push({
      text: 'C3F',
      key: 'mavuikaSpins',
      characterKey: 'Mavuika',
      label: t(
        'teamOpt.writer.syntax.spins',
        'Mavuika: 3 Flamestrider spins, then the finisher · 2 spins, then a dash (no finisher)'
      ),
    })
  if (aimedBowMembers.length)
    tokens.push({
      text: 'CA[weakspot]',
      key: 'bowWeakspot',
      ...(aimedBowMembers.length === 1 && { characterKey: aimedBowMembers[0] }),
      label: t('teamOpt.writer.syntax.weakspotTeam', {
        defaultValue:
          '{{names}}: Charged aimed shot hitting a weak point (triggers Prototype Crescent)',
        names: aimedBowMembers.map(nameOf).join(', '),
      }),
    })
  if (has('Iansan'))
    tokens.push({
      text: 'N3[movement=4]',
      key: 'iansanMovement',
      characterKey: 'Iansan',
      label: t(
        'teamOpt.writer.syntax.movement',
        'After any action: the metres the active member moves with it, each normal attack counted (gcsim’s movement). Only Iansan’s Kinetic Energy Scale uses it: 0.67 Nightsoul points a metre while another member is on the field, 6 m an action when not written'
      ),
    })
  if (has('Wanderer'))
    tokens.push({
      text: 'D?/CA',
      key: 'wandererDash',
      characterKey: 'Wanderer',
      label: t(
        'teamOpt.writer.syntax.dashReady',
        'Wanderer: dash only with Descent, otherwise a Charged Attack'
      ),
    })

  tokens.push({
    text: 'Q[every=2]',
    key: 'every',
    label: t(
      'teamOpt.writer.syntax.every',
      'Only in every 2nd · 3rd rotation, up to every 6th. Works on any action. In the others it is left out, or its fallback plays: Q[every=2]/N3'
    ),
  })
  tokens.push({
    text: '->',
    key: 'next',
    label: t('teamOpt.writer.token.next', 'Next step or another member'),
  })

  return tokens
}

/**
 * Syntax reference rows tailored to the current team: team-specific mechanics first, followed by
 * concise universal syntax without unrelated characters' options.
 */
export function teamSyntaxRows(
  members: readonly { characterKey: CharacterKey }[],
  names: readonly RotationMember[],
  t: TFunction,
  constellations?: Partial<Record<CharacterKey, number>>
): {
  teamRows: WriterSyntaxRow[]
  generalRows: WriterSyntaxRow[]
  examples: WriterSyntaxRow[]
} {
  const {
    has,
    nameOf,
    holdMembers,
    entryMembers,
    plungeHeightMembers,
    bowMembers,
    foresightMember,
  } = teamCapabilities(members, names)
  const sandroneC1 = (constellations?.Sandrone ?? 0) >= 1
  const firstName = names[0]?.name ?? 'Name'
  const secondName = names[1]?.name ?? firstName

  const teamRows: WriterSyntaxRow[] = []
  if (has('YumemizukiMizuki'))
    teamRows.push(
      {
        code: 'E W0.8 OUT0.8 W7.4',
        characterKey: 'YumemizukiMizuki',
        meaning: t(
          'teamOpt.writer.syntax.mizukiOutOfRange',
          'Mizuki’s pull-out tech. After E and a short wait, move out of cloud range for 0.8 s and return. A cloud due during OUT waits until she returns. OUT48f is the same duration in frames.'
        ),
      },
      {
        code: 'E W0.8 OUT0.8 W4.5 Q W0.5',
        characterKey: 'YumemizukiMizuki',
        meaning: t(
          'teamOpt.writer.syntax.mizukiOutOfRangeBurst',
          'Timed Burst variant. If Q Swirls after Revelation is ready, it can enhance the 11th cloud while it is in flight. Check the timing and Cryo aura in your team’s timeline.'
        ),
      }
    )
  if (has('Xiao'))
    teamRows.push(
      {
        code: 'E E Q 12[J HP[collision]]',
        characterKey: 'Xiao',
        meaning: t(
          'teamOpt.writer.syntax.xiaoRotation',
          'Xiao: both Skill charges, then Q, then 12 jump-plunges: 12 fit in Bane of All Evil’s 15 s, 13 only barely. [collision] adds the hit on the way down ([collision=0.5]: on half of them).'
        ),
      },
      {
        code: 'J HP · J LP',
        characterKey: 'Xiao',
        meaning: t(
          'teamOpt.writer.syntax.xiaoJump',
          'Xiao: write the jump before every plunge. In Bane of All Evil, J is his high jump; HP plunges from it as a high plunge, LP as a low one. Under Xianyun’s Adeptal Assistance, write the same: her assisted jump and plunge are played.'
        ),
      }
    )
  if (holdMembers.length) {
    teamRows.push({
      code: 'hE',
      meaning: t('teamOpt.writer.syntax.holdTeam', {
        defaultValue: 'Held Elemental Skill ({{names}})',
        names: holdMembers.map(nameOf).join(', '),
      }),
      ...(holdMembers.length === 1 && { characterKey: holdMembers[0] }),
    })
  }
  if (entryMembers.length) {
    teamRows.push({
      code: 'entry',
      meaning: t('teamOpt.writer.syntax.entryTeam', {
        defaultValue:
          'Swap in only for {{names}} swap-in effect (a name alone mid-rotation is the same)',
        names: entryMembers.map(nameOf).join(', '),
      }),
      ...(entryMembers.length === 1 && { characterKey: entryMembers[0] }),
    })
  }
  if (has('Gaming'))
    teamRows.push({
      code: 'Q[man_chai_delay=40] · E P[man_chai_delay=40]',
      characterKey: 'Gaming',
      meaning: t(
        'teamOpt.writer.syntax.gamingManChai',
        'Gaming: the frames until Suanni Man Chai comes back, from the hit (gcsim’s man_chai_delay; 100 after the Burst, 92 after an E-plunge). Each return while Gaming is on the field resets his Skill’s cooldown, so a quicker one fits more E-plunges in Wushou Stance. He only comes while Gaming’s HP is above 50%'
      ),
    })
  // (Xiao's own rows above cover his)
  const otherHeights = plungeHeightMembers.filter((k) => k !== 'Xiao')
  if (otherHeights.length) {
    teamRows.push({
      code: 'HP · LP · HP[collision]',
      meaning: t('teamOpt.writer.syntax.plungeTeam', {
        defaultValue:
          '{{names}}: high or low plunge (P alone: usual height); HP[collision] adds the collision hit on the way down (HP[collision=0.5] on half)',
        names: otherHeights.map(nameOf).join(', '),
      }),
      ...(otherHeights.length === 1 && {
        characterKey: otherHeights[0],
      }),
    })
  }
  if (has('Fischl'))
    teamRows.push({
      code: 'E[recast]',
      characterKey: 'Fischl',
      meaning: t(
        'teamOpt.writer.syntax.fischlRecast',
        'Fischl: call the Oz out back to her side (the Burst’s Oz too) instead of summoning a new one; a plain E waits for him to leave'
      ),
    })
  if (foresightMember)
    teamRows.push({
      code: 'E[foresight=crit,er]',
      characterKey: foresightMember,
      meaning: foresightMeaning(t, nameOf(foresightMember)),
    })
  if (has('Beidou'))
    teamRows.push({
      code: 'hE[stacks=1]',
      characterKey: 'Beidou',
      meaning: t(
        'teamOpt.writer.syntax.stacks',
        'Beidou: hold for 1 Polaris stack (0.8 s each; hE alone holds for 2, the maximum bonus)'
      ),
    })
  if (has('Sandrone'))
    teamRows.push({
      code: sandroneC1 ? 'CA[beams=6] · CA[beams=2]' : 'CA[beams=2]',
      characterKey: 'Sandrone',
      meaning: sandroneC1
        ? t(
            'teamOpt.writer.syntax.beamsC1',
            'Sandrone (C1+): full 6-beam charge (plain CA stays 3 beams; write CA[beams=1] to CA[beams=6])'
          )
        : t(
            'teamOpt.writer.syntax.beams',
            'Sandrone: release after 2 condensed beams (3 by default, up to 6 from C1)'
          ),
    })
  if (has('Ganyu'))
    teamRows.push({
      code: 'CA[ground]',
      characterKey: 'Ganyu',
      meaning: t(
        'teamOpt.writer.syntax.ground',
        'Ganyu: shoot the Frostflake Arrow at the ground next to the opponent. The arrow misses and only its bloom hits, so the arrow’s Cryo leaves the aura alone (Melt teams)'
      ),
    })
  if (has('Arlecchino'))
    teamRows.push({
      code: 'CA[cancel] D',
      characterKey: 'Arlecchino',
      meaning: t(
        'teamOpt.writer.syntax.cancel',
        'Arlecchino: cancel the Charged Attack with a dash or jump before it hits. She still absorbs the Blood-Debt Directive (Bond of Life, C2’s Bloodfire), without using up the aura for Melt'
      ),
    })
  if (has('Chasca'))
    teamRows.push({
      code: 'CA[bullets=4]',
      characterKey: 'Chasca',
      meaning: t(
        'teamOpt.writer.syntax.bullets',
        'Chasca: fire after loading 4 bullets (6 by default)'
      ),
    })
  if (has('Mitya'))
    teamRows.push({
      code: 'CA[beacons=2] D',
      characterKey: 'Mitya',
      meaning: t(
        'teamOpt.writer.syntax.beacons',
        'Mitya: hold Gradient Detonation until 2 Gradient Beacons are spent, then dash or jump. The others stay, and there is no finishing strike'
      ),
    })
  if (has('Mavuika'))
    teamRows.push({
      code: 'C3F · C2D',
      characterKey: 'Mavuika',
      meaning: t(
        'teamOpt.writer.syntax.spins',
        'Mavuika: 3 Flamestrider spins, then the finisher · 2 spins, then a dash (no finisher)'
      ),
    })
  if (bowMembers.length)
    teamRows.push({
      code: 'CA[weakspot]',
      ...(bowMembers.length === 1 && { characterKey: bowMembers[0] }),
      meaning: t('teamOpt.writer.syntax.weakspotTeam', {
        defaultValue:
          '{{names}}: Charged aimed shot hitting a weak point (triggers Prototype Crescent)',
        names: bowMembers.map(nameOf).join(', '),
      }),
    })
  if (has('Iansan'))
    teamRows.push({
      code: 'N3[movement=4]',
      characterKey: 'Iansan',
      meaning: t(
        'teamOpt.writer.syntax.movement',
        'After any action: the metres the active member moves with it, each normal attack counted (gcsim’s movement). Only Iansan’s Kinetic Energy Scale uses it: 0.67 Nightsoul points a metre while another member is on the field, 6 m an action when not written'
      ),
    })
  if (has('Tartaglia'))
    teamRows.push({
      code: 'WK E',
      characterKey: 'Tartaglia',
      meaning: t(
        'teamOpt.writer.syntax.walkTartaglia',
        'Tartaglia: after a walk his next Skill is his walking one'
      ),
    })
  if (has('Wanderer'))
    teamRows.push({
      code: 'D?/CA',
      characterKey: 'Wanderer',
      meaning: t(
        'teamOpt.writer.syntax.dashReady',
        'Wanderer: dash only with Descent, otherwise a Charged Attack'
      ),
    })

  const generalRows: WriterSyntaxRow[] = [
    {
      code: `${firstName} E Q`,
      meaning: t(
        'teamOpt.writer.syntax.step',
        'A step: who acts, then their actions. Names can be short (bina, ei).'
      ),
    },
    {
      code: '->',
      meaning: t(
        'teamOpt.writer.syntax.next',
        'Next step. Also →, >, -, –, a comma or a new line.'
      ),
    },
    {
      code: holdMembers.length ? 'E / tE · hE' : 'E',
      meaning: holdMembers.length
        ? t('teamOpt.writer.syntax.skill', 'Elemental Skill, tapped · held')
        : t('teamOpt.writer.syntax.skillTapOnly', 'Elemental Skill'),
    },
    {
      code: 'Q',
      meaning: t('teamOpt.writer.syntax.burst', 'Elemental Burst'),
    },
    {
      code: 'N1 – N6',
      meaning: t(
        'teamOpt.writer.syntax.normal',
        'A normal attack string of that many hits'
      ),
    },
    {
      code: 'N3-4',
      meaning: t(
        'teamOpt.writer.syntax.normalFrom',
        'The string carrying on: its 3rd to 4th hits, after an action that keeps it going (N2 after a Skill starts over)'
      ),
    },
    {
      code: 'CA',
      meaning: t('teamOpt.writer.syntax.charged', 'Charged Attack'),
    },
    {
      code: 'D · J',
      meaning: t('teamOpt.writer.syntax.dashJump', 'Dash · jump'),
    },
    {
      code: 'P · HP · LP · HP[collision]',
      meaning: t(
        'teamOpt.writer.syntax.plunges',
        'Plunging Attack: P at the usual height, HP a high plunge, LP a low one; [collision] adds the hit on the way down ([collision=0.5]: on half of them). Heights and the collision hit are played for Xiao, Hu Tao, Diluc and Furina; others play their usual plunge'
      ),
    },
    {
      code: '4[N5 CD] · 4(N5 CD)',
      meaning: t(
        'teamOpt.writer.syntax.repeat',
        'A group that many times (up to 20), as N5 CD four times'
      ),
    },
    {
      code: 'W1.5 · W90f',
      meaning: t(
        'teamOpt.writer.syntax.waitString',
        'Wait 1.5 s · 90 frames, from when the next action could start (gcsim’s wait); the Normal Attack string goes on after it'
      ),
    },
    {
      code: 'WK · WK11f',
      meaning: t(
        'teamOpt.writer.syntax.walkString',
        'Walk 1 frame · 11 frames, once the action before it has ended (gcsim’s walk): the next Normal Attack starts again at N1'
      ),
    },
    {
      code: 'E? · Q?',
      meaning: t(
        'teamOpt.writer.syntax.ready',
        'Cast only when ready: skipped instead of waiting, on cooldown or (Energy timeline) short of Energy (ER calc: Q? defaults to every 2nd burst; set your own on its Burst chip)'
      ),
    },
    {
      code: 'Q?1 · E?30f',
      meaning: t(
        'teamOpt.writer.syntax.readyWithin',
        'Waits up to 1 s · 30 frames for it to be ready, else skipped; skipped at once when it can’t be ready in that time'
      ),
    },
    {
      code: 'Q[every=2] · E[every=3]',
      meaning: t(
        'teamOpt.writer.syntax.every',
        'Only in every 2nd · 3rd rotation, up to every 6th. Works on any action. In the others it is left out, or its fallback plays: Q[every=2]/N3'
      ),
    },
    {
      code: 'E!',
      meaning: t(
        'teamOpt.writer.syntax.assumeReset',
        'Like E?, with a Sacrificial weapon taken to have reset the Skill: it plays whenever the weapon could have reset it (its own cooldown over), not by chance'
      ),
    },
    {
      code: 'Q?/N4 · E?/N2 · EQ/E',
      meaning: t(
        'teamOpt.writer.syntax.otherwise',
        'Cast only when ready, otherwise play the fallback after "/" (a Burst there is cast only when ready too; ER calc defaults to every 2nd burst)'
      ),
    },
    {
      code: '[Q E]?/[N3 N3]',
      meaning: t(
        'teamOpt.writer.syntax.group',
        'A group cast only when its first Skill or Burst is ready, otherwise the fallback group plays instead of all of it. Without /[…] the whole group is skipped. Spaces are fine inside the brackets.'
      ),
    },
    {
      code: '[E? E W8 : W8]',
      meaning: t(
        'teamOpt.writer.syntax.ternary',
        'Either-or: when the Skill or Burst marked "?" is ready, it and the rest play, otherwise what comes after ":" (the same as [E E W8]?/[W8]). Without ": …" nothing plays instead.'
      ),
    },
    {
      code: `{${secondName} Q? -> ${firstName} E | ${firstName} N1}`,
      meaning: t(
        'teamOpt.writer.syntax.block',
        'A block of whole steps, any members: decided as it starts by its first "?" Skill or Burst (wherever it is). Ready: the steps before "|" play; not ready: the steps after it, with no swap to anyone it leaves out (gcsim\'s if … else).'
      ),
    },
    {
      code: `{if .element.t0.pyro: ${firstName} E | ${firstName} N1} · {while f() < 600: ${firstName} N1}`,
      meaning: t(
        'teamOpt.writer.syntax.conditions',
        'A block decided by a gcsim condition, read in the fight as it starts: readiness and cooldowns (.x.skill.ready, .x.burst.cd), the party\'s Stamina (.stam), the Normal Attack count (.x.normal), the enemy\'s aura (.element.t0.pyro), f() and rand(), and what a kit adds. "while" plays its steps again while it holds (for up to 60 s).'
      ),
    },
    {
      code: 'PU · PU[pyro]',
      meaning: t(
        'teamOpt.writer.syntax.shard',
        "Pick up a Crystallize shard now (any, or of that element), as gcsim's pick_up_crystallize. With PU in the rotation, shards are picked up only where it says. Without it, a dash picks one up, and whoever wears Archaic Petra dashes to one before leaving the field."
      ),
    },
    {
      code: '(note) · A/B',
      meaning: t(
        'teamOpt.writer.syntax.notes',
        'Ignored · the first one is played'
      ),
    },
    {
      code: `-> ${firstName}`,
      meaning: t(
        'teamOpt.writer.syntax.loop',
        'End with the first member: where the rotation loops'
      ),
    },
  ]

  // whole rotations: the conditional and repeated forms together, with this team's names
  const examples: WriterSyntaxRow[] = [
    {
      code: `${firstName} E [Q E]?/[N3 N3] N2`,
      meaning: t('teamOpt.writer.example.group', {
        defaultValue:
          'When Q is ready: Q, then the Skill again. When it is not: N3 N3 instead of both. With a Burst cooldown longer than the rotation, that is every other rotation; Burst: Every 2nd or Every 3rd in the ER calculator sets how often instead.',
      }),
    },
    {
      code: `${secondName} E Q?/N4 -> ${firstName} E N3`,
      meaning: t(
        'teamOpt.writer.example.fallback',
        'One action in place of the Burst when it is not ready: N4 instead of Q.'
      ),
    },
    {
      code: `${firstName} E? 3[N3 CA] Q?`,
      meaning: t(
        'teamOpt.writer.example.ready',
        'Skill and Burst only when ready, skipped (never waited for) otherwise; N3 CA played three times.'
      ),
    },
  ]

  return { teamRows, generalRows, examples }
}
