import { iconInlineProps } from '@genshin-optimizer/common/svgicons'
import { cond, resonanceFormulas } from '@genshin-optimizer/engine/formulas'
import { imgAssets } from '@genshin-optimizer/gi/assets'
import {
  allLunarReactionKeys,
  type CharacterKey,
  type ElementKey,
} from '@genshin-optimizer/gi/consts'
import { Translate } from '@genshin-optimizer/gi/i18n'
import {
  AnemoIcon,
  CryoIcon,
  DendroIcon,
  ElectroIcon,
  GeoIcon,
  HydroIcon,
  PyroIcon,
} from '@genshin-optimizer/gi/svgicons'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { greaterEq, infoMut, percent, tally } from '@genshin-optimizer/gi/wr'
import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import type { CharacterSheet } from './Characters/CharacterSheet'
import ElementCycle from './ElementCycle'
import { st, stg } from './SheetUtil'
import type { DocumentSection, IDocumentConditionalExclusive } from './sheet'

export const { resonanceData } = resonanceFormulas
const {
  condERHit,
  condERHitPath,
  condERShield,
  condERShieldPath,
  condSG2ele,
  condSG2elePath,
  condSG3ele,
  condSG3elePath,
  condSI,
  condSIPath,
  erNodeDMG_resonanceDisp,
  erNodeRes_disp,
  erNodeshield_disp,
  ffNodeDisp,
  iwNodeCDDisp,
  iwNodeMoveDisp,
  iwNodeStamDisp,
  pcNodes,
  sg2ele_eleMasDisp,
  sg3ele_eleMasDisp,
  sgBase_eleMasDisp,
  siNodeDisp,
  swNodeDisp,
  teamSize,
} = resonanceFormulas

const tr = (strKey: string) => (
  <Translate ns="elementalResonance_gen" key18={strKey} />
)
const trm = (strKey: string) => (
  <Translate ns="elementalResonance" key18={strKey} />
)

export type IResonance = {
  /** An elemental resonance's element */
  element?: ElementKey
  name: ReactNode
  desc: ReactNode
  icon: ReactNode
  canShow: (data: UIData) => boolean
  sections: DocumentSection[]
}

const protectiveCanopy: IResonance = {
  name: tr('ProtectiveCanopy.name'),
  desc: tr('ProtectiveCanopy.desc'),
  icon: (
    <span>
      <ElementCycle iconProps={iconInlineProps} /> x4
    </span>
  ),
  canShow: (data: UIData) => data.get(tally.ele).value >= 4,
  sections: [
    {
      teamBuff: true,
      fields: Object.values(pcNodes).map(([_n, node]) => ({ node })),
    },
  ],
}
const ferventFlames: IResonance = {
  element: 'pyro',
  name: tr('FerventFlames.name'),
  desc: tr('FerventFlames.desc'),
  icon: (
    <span>
      <PyroIcon {...iconInlineProps} /> <PyroIcon {...iconInlineProps} />
    </span>
  ),
  canShow: (data: UIData) =>
    data.get(tally.pyro).value >= 2 && data.get(teamSize).value >= 4,
  sections: [
    {
      teamBuff: true,
      fields: [
        {
          text: st('effectDuration.cryo'),
          value: -40,
          unit: '%',
        },
        {
          node: ffNodeDisp,
        },
      ],
    },
  ],
}
const soothingWaters: IResonance = {
  element: 'hydro',
  name: tr('SoothingWater.name'),
  desc: tr('SoothingWater.desc'),
  icon: (
    <span>
      <HydroIcon {...iconInlineProps} /> <HydroIcon {...iconInlineProps} />
    </span>
  ),
  canShow: (data: UIData) =>
    data.get(tally.hydro).value >= 2 && data.get(teamSize).value >= 4,
  sections: [
    {
      teamBuff: true,
      fields: [
        {
          text: st('effectDuration.pyro'),
          value: -40,
          unit: '%',
        },
        {
          node: swNodeDisp,
        },
      ],
    },
  ],
}
const shatteringIce: IResonance = {
  element: 'cryo',
  name: tr('ShatteringIce.name'),
  desc: tr('ShatteringIce.desc'),
  icon: (
    <span>
      <CryoIcon {...iconInlineProps} /> <CryoIcon {...iconInlineProps} />
    </span>
  ),
  canShow: (data: UIData) =>
    data.get(tally.cryo).value >= 2 && data.get(teamSize).value >= 4,
  sections: [
    {
      teamBuff: true,
      fields: [
        {
          text: st('effectDuration.electro'),
          value: -40,
          unit: '%',
        },
      ],
    },
    {
      teamBuff: true,
      path: condSIPath,
      value: condSI,
      name: st('enemyAffected.frozenOrCryo'),
      header: {
        title: tr('ShatteringIce.name'),
        icon: <CryoIcon />,
      },
      states: {
        on: {
          fields: [
            {
              node: siNodeDisp,
            },
          ],
        },
      },
    },
  ],
}

// High Voltage
const highVoltage: IResonance = {
  element: 'electro',
  name: tr('HighVoltage.name'),
  desc: tr('HighVoltage.desc'),
  icon: (
    <span>
      <ElectroIcon {...iconInlineProps} /> <ElectroIcon {...iconInlineProps} />
    </span>
  ),
  canShow: (data: UIData) =>
    data.get(tally.electro).value >= 2 && data.get(teamSize).value >= 4,
  sections: [
    {
      teamBuff: true,
      fields: [
        {
          text: st('effectDuration.hydro'),
          value: -40,
          unit: '%',
        },
      ],
    },
  ],
}
const impetuousWinds: IResonance = {
  element: 'anemo',
  name: tr('ImpetuousWinds.name'),
  desc: tr('ImpetuousWinds.desc'),
  icon: (
    <span>
      <AnemoIcon {...iconInlineProps} /> <AnemoIcon {...iconInlineProps} />
    </span>
  ),
  canShow: (data: UIData) =>
    data.get(tally.anemo).value >= 2 && data.get(teamSize).value >= 4,
  sections: [
    {
      teamBuff: true,
      fields: [
        {
          node: iwNodeStamDisp,
        },
        {
          node: iwNodeMoveDisp,
        },
        {
          node: iwNodeCDDisp,
        },
      ],
    },
  ],
}
const enduringRock: IResonance = {
  element: 'geo',
  name: tr('EnduringRock.name'),
  desc: tr('EnduringRock.desc'),
  icon: (
    <span>
      <GeoIcon {...iconInlineProps} /> <GeoIcon {...iconInlineProps} />
    </span>
  ),
  canShow: (data: UIData) =>
    data.get(tally.geo).value >= 2 && data.get(teamSize).value >= 4,
  sections: [
    {
      teamBuff: true,
      text: tr('EnduringRock.desc'),
      fields: [
        {
          node: erNodeshield_disp,
        },
      ],
    },
    {
      teamBuff: true,
      path: condERShieldPath,
      value: condERShield,
      header: {
        title: tr('EnduringRock.name'),
        icon: <GeoIcon />,
      },
      name: trm('EnduringRock.baseCond'),
      states: {
        on: {
          fields: [
            {
              node: erNodeDMG_resonanceDisp,
            },
          ],
        },
      },
    },
    {
      teamBuff: true,
      path: condERHitPath,
      value: condERHit,
      header: {
        title: tr('EnduringRock.name'),
        icon: <GeoIcon />,
      },
      name: trm('EnduringRock.hitCond'),
      states: {
        on: {
          fields: [
            {
              node: erNodeRes_disp,
            },
            {
              text: stg('duration'),
              value: 15,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
const sprawlingGreenery: IResonance = {
  element: 'dendro',
  name: tr('SprawlingGreenery.name'),
  desc: tr('SprawlingGreenery.desc'),
  icon: (
    <span>
      <DendroIcon {...iconInlineProps} /> <DendroIcon {...iconInlineProps} />
    </span>
  ),
  canShow: (data: UIData) =>
    data.get(tally.dendro).value >= 2 && data.get(teamSize).value >= 4,
  sections: [
    {
      teamBuff: true,
      text: tr('SprawlingGreenery.desc'),
      fields: [{ node: sgBase_eleMasDisp }],
    },
    {
      teamBuff: true,
      path: condSG2elePath,
      value: condSG2ele,
      header: {
        title: tr('SprawlingGreenery.name'),
        icon: <DendroIcon />,
      },
      name: trm('SprawlingGreenery.cond2ele'),
      states: {
        on: {
          fields: [
            {
              node: sg2ele_eleMasDisp,
            },
            {
              text: stg('duration'),
              value: 6,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      teamBuff: true,
      path: condSG3elePath,
      value: condSG3ele,
      header: {
        title: tr('SprawlingGreenery.name'),
        icon: <DendroIcon />,
      },
      name: trm('SprawlingGreenery.cond3ele'),
      states: {
        on: {
          fields: [
            {
              node: sg3ele_eleMasDisp,
            },
            {
              text: stg('duration'),
              value: 6,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}

export function getMoonsignSheet(uiData: UIData | undefined): IResonance {
  return {
    name: tr('Moonsign.name'),
    desc: tr('Moonsign.desc'),
    icon: (
      <Box
        component="img"
        src={imgAssets.resonance.moonsign}
        alt=""
        width="2em"
        height="auto"
      />
    ),
    canShow: (data) => data.get(tally.moonsign).value >= 1,
    sections: [
      {
        teamBuff: true,
        header: {
          title: tr('Moonsign.nascentGleam.name'),
          icon: (
            <Box
              component="img"
              src={imgAssets.resonance.moonsign}
              alt=""
              width="2em"
              height="auto"
            />
          ),
        },
        fields: [
          {
            text: tr('Moonsign.nascentGleam.desc'),
          },
        ],
      },
      {
        teamBuff: true,
        canShow: greaterEq(tally.moonsign, 2, 1),
        header: {
          title: tr('Moonsign.ascendantGleam.name'),
          description: tr('Moonsign.ascendantGleam.desc'),
          icon: (
            <Box display="flex">
              <Box
                component="img"
                src={imgAssets.resonance.moonsign}
                alt=""
                width="2em"
                height="auto"
              />
              <Box
                component="img"
                src={imgAssets.resonance.moonsign}
                alt=""
                width="2em"
                height="auto"
              />
            </Box>
          ),
        },
        // We handle the moonsign conditionals per-character in TeamComponents.tsx,
        // using MoonsignConditionalSection below, this just shows the buff
        // Grabbed using UIData funkiness
        fields: uiData
          ? allLunarReactionKeys.map((lr) => ({
              node: infoMut(
                percent(
                  uiData.getDisplayAt(['moonsign', `${lr}_dmg_`])?.value ?? 0
                ),
                {
                  path: `${lr}_dmg_`,
                  isTeamBuff: true,
                }
              ),
            }))
          : [],
      },
    ],
  }
}

export const hexereiSheet: IResonance = {
  name: tr('Hexerei.name'),
  desc: tr('Hexerei.desc'),
  icon: (
    <>
      <Box
        component="img"
        src={imgAssets.resonance.hexerei}
        alt=""
        width="2em"
        height="auto"
      />
      <Box
        component="img"
        src={imgAssets.resonance.hexerei}
        alt=""
        width="2em"
        height="auto"
      />
    </>
  ),
  canShow: (data) => data.get(tally.hexerei).value >= 2,
  sections: [
    {
      teamBuff: true,
      header: {
        title: tr('Hexerei.name'),
        icon: (
          <>
            <Box
              component="img"
              src={imgAssets.resonance.hexerei}
              alt=""
              width="2em"
              height="auto"
            />
            <Box
              component="img"
              src={imgAssets.resonance.hexerei}
              alt=""
              width="2em"
              height="auto"
            />
          </>
        ),
      },
      fields: [
        {
          text: tr('Hexerei.desc'),
        },
      ],
    },
  ],
}

// Conditional section to be inserted into each character sheet display
export function MoonsignConditionalSection(
  key: CharacterKey,
  sheet: CharacterSheet
): IDocumentConditionalExclusive {
  const [condMoonsignAfterSkillBurstPath, condMoonsignAfterSkillBurst] = cond(
    key,
    'moonsignAfterSkillBurst'
  )
  return {
    canShow: greaterEq(tally.moonsign, 2, 1),
    path: condMoonsignAfterSkillBurstPath,
    value: condMoonsignAfterSkillBurst,
    header: {
      title: tr('Moonsign.ascendantGleam.name'),
      description: tr('Moonsign.ascendantGleam.desc'),
      icon: (
        <Box display="flex">
          <Box
            component="img"
            src={imgAssets.resonance.moonsign}
            alt=""
            width="2em"
            height="auto"
          />
          <Box
            component="img"
            src={imgAssets.resonance.moonsign}
            alt=""
            width="2em"
            height="auto"
          />
        </Box>
      ),
    },
    teamBuff: true,
    name: st('afterUse.skillOrBurst'),
    states: {
      on: {
        fields: [
          ...allLunarReactionKeys.flatMap((lr) => [
            {
              node: sheet.data.display!['moonsign']![`${lr}_dmg_`],
            },
            {
              node: sheet.data.display!['moonsign']![`${lr}_dmg_Inactive`],
            },
          ]),
          {
            text: stg('duration'),
            value: 20,
            unit: 's',
          },
        ],
      },
    },
  }
}

export const resonanceSheets: IResonance[] = [
  protectiveCanopy,
  ferventFlames,
  soothingWaters,
  shatteringIce,
  highVoltage,
  impetuousWinds,
  enduringRock,
  sprawlingGreenery,
]
