import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { allStellarReactionKeys } from '@genshin-optimizer/gi/consts'
import {
  constant,
  greaterEq,
  infoMut,
  input,
  type NumNode,
  percent,
  prod,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0_stellarconduct_baseDmg_,
  a0_stellarswirl_baseDmg_,
  a4_stellarswirl_mult_,
  burstC3,
  condAccolades,
  condAccoladesPath,
  condBlessing,
  condBlessingPath,
  condBurst,
  condBurstPath,
  condRadiance,
  condRadiancePath,
  data,
  dm,
  dmgFormulas,
  key,
  love,
  mkAtkCopies,
  mkC2Love,
  mkC2Special,
  mkC4Mult,
  mkC6HonorSpecial,
  mkC6LoveSpecial,
  mkEmCopies,
  mkLove,
  mkOthersUnits,
  mkSelfUnits,
  skillC5,
} = characterFormulas.Anastasya

const ct = charTemplates(key)

// Display-only lines (not target dependent) so Anastasya's card shows what everyone gets.
const mkAccDisp = (
  units: NumNode,
  base: NumNode | number,
  minC: number,
  name: ReturnType<typeof ct.ch>
) =>
  infoMut(
    greaterEq(
      input.asc,
      1,
      greaterEq(input.constellation, minC, prod(units, mkC4Mult(), base))
    ),
    { name, isTeamBuff: true }
  )
const ONE = constant(1),
  ZERO = constant(0)
const accDispFields = () => [
  {
    node: infoMut(
      mkAccDisp(
        mkSelfUnits(),
        percent(dm.passive1.critDMG_),
        0,
        ct.ch('dispCdSelf')
      ),
      { unit: '%' }
    ),
  },
  {
    node: infoMut(
      mkAccDisp(
        mkOthersUnits(),
        percent(dm.passive1.critDMG_),
        0,
        ct.ch('dispCdOthers')
      ),
      { unit: '%' }
    ),
  },
  {
    node: infoMut(
      mkAccDisp(
        mkAtkCopies(ONE, ONE),
        percent(dm.constellation1.cryo_atk_),
        1,
        ct.ch('dispAtkSelf')
      ),
      { unit: '%' }
    ),
  },
  {
    node: mkAccDisp(
      mkEmCopies(ONE, ONE),
      dm.constellation1.eleMas,
      1,
      ct.ch('dispEmSelf')
    ),
  },
  {
    node: infoMut(
      mkAccDisp(
        mkAtkCopies(ZERO, ONE),
        percent(dm.constellation1.cryo_atk_),
        1,
        ct.ch('dispAtkCryo')
      ),
      { unit: '%' }
    ),
  },
  {
    node: infoMut(
      mkAccDisp(
        mkAtkCopies(ZERO, ZERO),
        percent(dm.constellation1.cryo_atk_),
        1,
        ct.ch('dispAtkNonCryo')
      ),
      { unit: '%' }
    ),
  },
  {
    node: mkAccDisp(
      mkEmCopies(ZERO, ZERO),
      dm.constellation1.eleMas,
      1,
      ct.ch('dispEmOthers')
    ),
  },
]
/** A buff that applies to both Stellar Glimmer reactions: one line each (it is the same value) */
const bothStellarFields = (
  mk: () => NumNode,
  suffix: '_critDMG_' | '_specialDmg_',
  isTeamBuff = true
) =>
  allStellarReactionKeys.map((k) => ({
    node: infoMut(mk(), { path: `${k}${suffix}`, isTeamBuff }),
  }))

const stellarFields = (
  sc: NumNode,
  ss: NumNode,
  scName: ReturnType<typeof ct.ch>,
  ssName: ReturnType<typeof ct.ch>
) => [
  { node: infoMut(sc, { name: scName }) },
  { node: infoMut(ss, { name: ssName }) },
]

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    { text: ct.chg('auto.fields.normal') },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 2 ? 2 : i === 3 ? 3 : undefined,
        }),
      })),
    },
    { text: ct.chg('auto.fields.charged') },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.fullyCharged, {
            name: ct.chg('auto.skillParams.6'),
          }),
        },
      ],
    },
    { text: ct.chg('auto.fields.plunging') },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.plunging.dmg, {
            name: stg('plunging.dmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging.low, {
            name: stg('plunging.low'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging.high, {
            name: stg('plunging.high'),
          }),
        },
      ],
    },
  ]),

  skill: ct.talentTem('skill', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.tapDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.holdDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.crownDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        ...stellarFields(
          dmgFormulas.skill.crownSc,
          dmgFormulas.skill.crownSs,
          ct.ch('crownSc'),
          ct.ch('crownSs')
        ),
        ...dm.skill.honorHitArr.flatMap((_, i) => {
          const f = dmgFormulas.skill as Record<string, NumNode>
          return [
            {
              node: infoMut(f[`honor${i}`], {
                name: ct.chg(`skill.skillParams.${4 + i}`),
                multi: i === 1 ? 2 : i >= 3 ? 3 : undefined,
              }),
            },
            ...stellarFields(
              f[`honor${i}Sc`],
              f[`honor${i}Ss`],
              ct.ch(`honorSc.${i}`),
              ct.ch(`honorSs.${i}`)
            ),
          ]
        }),
        {
          text: ct.chg('skill.skillParams.14'),
          value: dm.skill.crownDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.15'),
          value: dm.skill.honorDuration,
          unit: 's',
        },
        { text: stg('cd'), value: dm.skill.cd, unit: 's' },
      ],
    },
    ct.condTem('skill', {
      path: condBlessingPath,
      value: condBlessing,
      name: ct.ch('blessingCond'),
      teamBuff: true,
      states: {
        love: {
          name: ct.ch('love'),
          fields: bothStellarFields(mkC2Love, '_critDMG_', false),
        },
        honor: { name: ct.ch('honor'), fields: [] },
      },
    }),
    ct.condTem('passive1', {
      path: condAccoladesPath,
      value: condAccolades,
      name: ct.ch('accoladesCond'),
      teamBuff: true,
      states: {
        on: {
          name: ct.ch('accoladesNormal'),
          fields: [
            ...accDispFields(),
            { text: stg('duration'), value: dm.passive1.duration, unit: 's' },
          ],
        },
        loveSeal: {
          name: ct.ch('accoladesLoveSeal'),
          fields: accDispFields(),
        },
        honorSeal: {
          name: ct.ch('accoladesHonorSeal'),
          fields: accDispFields(),
        },
      },
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.loveDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        ...stellarFields(
          dmgFormulas.burst.crownSc,
          dmgFormulas.burst.crownSs,
          ct.ch('burstCrownSc'),
          ct.ch('burstCrownSs')
        ),
        ...stellarFields(
          dmgFormulas.burst.triumphSc,
          dmgFormulas.burst.triumphSs,
          ct.ch('triumphSc'),
          ct.ch('triumphSs')
        ),
        ...stellarFields(
          dmgFormulas.burst.evernightSc,
          dmgFormulas.burst.evernightSs,
          ct.ch('evernightSc'),
          ct.ch('evernightSs')
        ),
        {
          node: infoMut(dmgFormulas.burst.doom1Dmg, {
            name: ct.chg('burst.skillParams.5'),
          }),
        },
        ...[0, 1, 2].flatMap((i) => {
          const f = dmgFormulas.burst as Record<string, NumNode>
          return stellarFields(
            f[`doom${i}Sc`],
            f[`doom${i}Ss`],
            ct.ch(`doomSc.${i}`),
            ct.ch(`doomSs.${i}`)
          )
        }),
        {
          text: ct.chg('burst.skillParams.9'),
          value: dm.burst.loveDuration,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.10'),
          value: dm.burst.honorDuration,
          unit: 's',
        },
        { text: stg('cd'), value: dm.burst.cd, unit: 's' },
        { text: stg('energyCost'), value: dm.burst.enerCost },
      ],
    },
    ct.condTem('burst', {
      path: condBurstPath,
      value: condBurst,
      name: ct.ch('burstCond'),
      teamBuff: true,
      canShow: love,
      states: {
        on: {
          fields: [
            {
              node: infoMut(mkLove(), {
                path: 'stellarconduct_dmg_',
                isTeamBuff: true,
              }),
            },
            {
              node: infoMut(mkLove(), {
                path: 'stellarswirl_dmg_',
                isTeamBuff: true,
              }),
            },
            { text: stg('duration'), value: dm.burst.loveDuration, unit: 's' },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.headerTem('passive1', {
      teamBuff: true,
      canShow: unequal(condAccolades, undefined, 1),
      fields: [
        ...accDispFields().slice(0, 2),
        { text: stg('duration'), value: dm.passive1.duration, unit: 's' },
      ],
    }),
    { fields: [{ text: ct.ch('accoladesHint') }] },
  ]),
  passive2: ct.talentTem('passive2', [
    ct.headerTem('passive2', {
      teamBuff: true,
      fields: [{ node: a4_stellarswirl_mult_ }],
    }),
  ]),
  passive3: ct.talentTem('passive3', [
    ct.headerTem('passive3', {
      teamBuff: true,
      fields: [
        {
          node: a0_stellarconduct_baseDmg_,
        },
        {
          node: a0_stellarswirl_baseDmg_,
        },
      ],
    }),
    ct.condTem('passive3', {
      path: condRadiancePath,
      value: condRadiance,
      name: st('elementalReaction.stellar.radiance'),
      teamBuff: true,
      states: {
        on: {
          name: st('elementalReaction.polestar.inside'),
          fields: [{ text: st('elementalReaction.stellar.gainRadianceSc') }],
        },
        ss: {
          name: st('elementalReaction.team.stellarswirl'),
          fields: [
            { text: st('elementalReaction.stellar.gainRadianceSs') },
            { text: stg('duration'), value: dm.passive3.ssDuration, unit: 's' },
          ],
        },
      },
    }),
  ]),
  passive: ct.talentTem('passive'),
  constellation1: ct.talentTem('constellation1', [
    ct.headerTem('constellation1', {
      teamBuff: true,
      canShow: unequal(condAccolades, undefined, 1),
      fields: accDispFields().slice(2),
    }),
    { fields: [{ text: ct.ch('c1Hint') }] },
  ]),
  constellation2: ct.talentTem('constellation2', [
    {
      fields: [
        ...bothStellarFields(mkC2Love, '_critDMG_'),
        ...bothStellarFields(mkC2Special, '_specialDmg_'),
      ],
    },
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    { fields: [{ text: ct.ch('c4Hint') }] },
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    {
      fields: [
        ...stellarFields(
          dmgFormulas.constellation6.triumphSc,
          dmgFormulas.constellation6.triumphSs,
          ct.ch('c6TriumphSc'),
          ct.ch('c6TriumphSs')
        ),
        ...stellarFields(
          dmgFormulas.constellation6.doom3Sc,
          dmgFormulas.constellation6.doom3Ss,
          ct.ch('c6DoomSc'),
          ct.ch('c6DoomSs')
        ),
        ...bothStellarFields(mkC6LoveSpecial, '_specialDmg_'),
        ...bothStellarFields(mkC6HonorSpecial, '_specialDmg_', false),
      ],
    },
  ]),
}

export default new CharacterSheet(sheet, data)
