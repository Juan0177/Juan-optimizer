import { objKeyMap } from '@genshin-optimizer/common/util'
import { reactionFormulas } from '@genshin-optimizer/engine/formulas'
import { imgAssets } from '@genshin-optimizer/gi/assets'
import { Translate } from '@genshin-optimizer/gi/i18n'
import {
  compareEq,
  equal,
  greaterEq,
  input,
  percent,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { Box } from '@mui/material'
import { st, stg } from './SheetUtil'
import type { DocumentConditional } from './sheet'

export const { reactionData } = reactionFormulas
const {
  condOppInsidePole,
  condOppInsidePolePath,
  condPolestarStacks,
  condPolestarStacksPath,
  condSuperconduct,
  condSuperconductPath,
  polestarStacksArr,
  polestarStacks_cryo_dmg_disp,
  polestarStacks_electro_dmg_disp,
  polestarStacks_stellarconduct_mult_disp,
  superconduct_physical_enemyRes_disp,
} = reactionFormulas

const tr = (strKey: string) => <Translate ns="reaction_gen" key18={strKey} />
const oppInsidePole_physical_enemyRes_disp = greaterEq(
  sum(tally.cryo, tally.electro),
  1,
  equal(
    condOppInsidePole,
    'on',
    compareEq(
      condSuperconduct,
      'on',
      percent(-0.4, {
        path: 'physical_enemyRes_',
        isTeamBuff: true,
        strikethrough: true,
      }),
      percent(-0.4, { path: 'physical_enemyRes_', isTeamBuff: true })
    )
  )
)

export const reactionConditionals: DocumentConditional[] = [
  {
    header: {
      title: tr('superconduct.name'),
      icon: (
        <Box
          component="img"
          src={imgAssets.reaction.superconduct}
          alt=""
          width="2em"
          height="auto"
        />
      ),
      description: tr('superconduct.desc'),
    },
    path: condSuperconductPath,
    value: condSuperconduct,
    name: st('enemyAffected.superconduct'),
    teamBuff: true,
    canShow: greaterEq(sum(tally.cryo, tally.electro), 1, 1),
    states: {
      on: {
        fields: [
          {
            node: superconduct_physical_enemyRes_disp,
          },
          {
            text: stg('duration'),
            value: 12,
            unit: 's',
          },
        ],
      },
    },
  },
  {
    header: {
      title: tr('stellarconduct.name'),
      icon: (
        <Box
          component="img"
          src={imgAssets.reaction.stellarconduct}
          alt=""
          width="2em"
          height="auto"
        />
      ),
      description: tr('stellarconduct.desc'),
    },
    path: condOppInsidePolePath,
    value: condOppInsidePole,
    name: st('elementalReaction.polestar.oppInside'),
    teamBuff: true,
    canShow: greaterEq(sum(tally.cryo, tally.electro), 1, 1),
    states: {
      on: {
        fields: [
          {
            node: oppInsidePole_physical_enemyRes_disp,
          },
        ],
      },
    },
  },
  {
    header: {
      title: tr('stellarconduct.fieldName'),
      icon: (
        <Box
          component="img"
          src={imgAssets.reaction.polestarField}
          alt=""
          width="2em"
          height="auto"
        />
      ),
      description: tr('stellarconduct.fieldDesc'),
    },
    path: condPolestarStacksPath,
    value: condPolestarStacks,
    name: st('elementalReaction.polestar.cond'),
    teamBuff: true,
    canShow: greaterEq(sum(tally.cryo, tally.electro), 1, 1),
    states: objKeyMap(polestarStacksArr, (stack) => ({
      name: st('stack', { count: stack }),
      fields: [
        {
          node: polestarStacks_cryo_dmg_disp,
        },
        {
          node: polestarStacks_electro_dmg_disp,
        },
        {
          node: polestarStacks_stellarconduct_mult_disp,
        },
        {
          // Anastasya A4 (only source of stellarswirl_mult_) -> Polestar Field gains 1 stack per release
          canShow: (data) => data.get(input.total.stellarswirl_mult_).value > 0,
          text: st('elementalReaction.polestar.anastasyaA4'),
        },
        {
          text: stg('duration'),
          value: 4,
          unit: 's',
        },
      ],
    })),
  },
]
