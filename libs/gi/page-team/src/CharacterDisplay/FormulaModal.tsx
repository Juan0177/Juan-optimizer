import { CardThemed, ModalWrapper, SqBadge } from '@genshin-optimizer/common/ui'
import type { AmpReactionKey } from '@genshin-optimizer/gi/consts'
import { allAmpReactionKeys } from '@genshin-optimizer/gi/consts'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import {
  AmpReactionModeText,
  calcFigureText,
  FormulaDataContext,
  GetCalcDisplay,
  getDisplayHeader,
  getDisplaySections,
  resolveInfo,
} from '@genshin-optimizer/gi/ui'
import type { CalcResult, UIData } from '@genshin-optimizer/gi/uidata'
import { useCounted } from '@genshin-optimizer/gi/usage'
import type { DisplaySub } from '@genshin-optimizer/gi/wr'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { Box, ButtonBase, Typography } from '@mui/material'
import { useContext, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DialogHead } from '../TeamOptimize/OptionTile'
import {
  Disclosure,
  focusSx,
  hairline,
  insetSx,
  numSx,
  quickSx,
  rowHoverSx,
  tokens,
} from '../TeamOptimize/ui'

/** How a figure is worked out (a click on its "?"), then every other figure of the character */
export default function FormulaModal() {
  const { modalOpen, data, node, setFormulaData } =
    useContext(FormulaDataContext)
  const { t } = useTranslation(['loadout', 'page_character'])
  useCounted('formulas', !!modalOpen)
  const titleId = useId()
  const [all, setAll] = useState(false)
  const close = () => {
    setFormulaData(undefined, undefined)
    setAll(false)
  }
  return (
    <ModalWrapper
      open={!!modalOpen}
      onClose={close}
      containerProps={{ maxWidth: 'md' }}
      aria-labelledby={titleId}
    >
      <CardThemed>
        <DialogHead
          title={<span id={titleId}>{t('showFormulas.title')}</span>}
          onClose={close}
        />
        {data && node && (
          <Box
            sx={{
              p: tokens.pad,
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
            }}
          >
            <Box sx={{ ...insetSx, px: 1.5, py: 1.25 }}>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 1.5,
                  mb: 1,
                }}
              >
                <FigureName node={node} />
                <Typography
                  component="strong"
                  sx={{ fontSize: 17, fontWeight: 650, ...numSx }}
                >
                  {calcFigureText(node)}
                </Typography>
              </Box>
              <Formula node={node} />
            </Box>
            <Disclosure
              label={t('page_character:allFormulas', 'All formulas')}
              open={all}
              onToggle={() => setAll(!all)}
            >
              <AllFormulas data={data} />
            </Disclosure>
          </Box>
        )}
      </CardThemed>
    </ModalWrapper>
  )
}

function FigureName({ node }: { node: CalcResult }) {
  const { variant, subVariant } = resolveInfo(node.info)
  return (
    <Box
      sx={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1.5,
        fontSize: 14,
        fontWeight: 600,
      }}
    >
      <span>{GetCalcDisplay(node).name}</span>
      {allAmpReactionKeys.includes(variant as AmpReactionKey) && (
        <AmpReactionModeText
          reaction={variant as AmpReactionKey}
          trigger={subVariant as 'cryo' | 'pyro' | 'hydro' | undefined}
        />
      )}
    </Box>
  )
}

/** The figure's formula, then those of the figures in it */
function Formula({ node }: { node: CalcResult }) {
  const { assignment, formulas } = GetCalcDisplay(node)
  return (
    <Box
      sx={{
        fontSize: 13.5,
        lineHeight: '21px',
        overflowWrap: 'anywhere',
        ...numSx,
        '& > * + *': { mt: 0.75, pt: 0.75, borderTop: hairline },
      }}
    >
      {assignment && <div>{assignment}</div>}
      {formulas.map((formula, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a formula is its place in the list
        <div key={i}>{formula}</div>
      ))}
    </Box>
  )
}

function AllFormulas({ data }: { data: UIData }) {
  const sections = useMemo(
    () =>
      getDisplaySections(data).filter(([, nodes]) =>
        Object.values(nodes).some((node) => !node.isEmpty)
      ),
    [data]
  )
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      {sections.map(([key, nodes]) => (
        <FormulaSection key={key} data={data} sectionKey={key} nodes={nodes} />
      ))}
    </Box>
  )
}

function FormulaSection({
  data,
  sectionKey,
  nodes,
}: {
  data: UIData
  sectionKey: string
  nodes: DisplaySub<CalcResult>
}) {
  const database = useDatabase()
  const { title, icon, action } = useMemo(
    () => getDisplayHeader(data, sectionKey, database),
    [database, data, sectionKey]
  )
  return (
    <Box component="section" sx={{ ...insetSx, overflow: 'hidden' }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          minHeight: 42,
          px: 1.5,
          borderBottom: hairline,
          fontSize: 13.5,
          fontWeight: 650,
        }}
      >
        {icon}
        <Box component="h3" sx={{ flex: 1, m: 0, font: 'inherit' }}>
          {title}
        </Box>
        {action && <SqBadge sx={{ fontSize: 11.5 }}>{action}</SqBadge>}
      </Box>
      {Object.entries(nodes).map(
        ([key, node]) => !node.isEmpty && <FormulaRow key={key} node={node} />
      )}
    </Box>
  )
}

function FormulaRow({ node }: { node: CalcResult }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <ButtonBase
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        sx={{
          width: '100%',
          minHeight: 34,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 1.5,
          textAlign: 'left',
          ...rowHoverSx,
          ...focusSx,
          '&:focus-visible': { outlineOffset: -2 },
        }}
      >
        <FigureName node={node} />
        <Box
          component="strong"
          sx={{ fontSize: 14, fontWeight: 600, ...numSx }}
        >
          {calcFigureText(node)}
        </Box>
        <ExpandMoreIcon
          sx={{
            fontSize: 18,
            color: 'text.secondary',
            ...quickSx,
            transform: open ? 'rotate(180deg)' : 'none',
          }}
        />
      </ButtonBase>
      {open && (
        <Box sx={{ px: 1.5, pt: 0.25, pb: 1.25 }}>
          <Formula node={node} />
        </Box>
      )}
    </>
  )
}
