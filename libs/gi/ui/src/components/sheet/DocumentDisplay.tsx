import type { CardBackgroundColor } from '@genshin-optimizer/common/ui'
import {
  CardHeaderCustom,
  CardThemed,
  Fold,
  InfoTooltipInline,
} from '@genshin-optimizer/common/ui'
import { evalIfFunc } from '@genshin-optimizer/common/util'
import type {
  DocumentSection,
  IDocumentFields,
  IDocumentHeader,
  IDocumentText,
} from '@genshin-optimizer/gi/sheets'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import type { SxProps } from '@mui/material'
import { Box, ButtonBase, Divider, Typography } from '@mui/material'
import { useContext, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DataContext } from '../../context'
import { ConditionalDisplay } from '../conditional/ConditionalDisplay'
import { FieldsDisplay } from './FieldDisplay'

export function DocumentDisplay({
  sections,
  teamBuffOnly,
  hideDesc = false,
  hideHeader = false,
  bgt = 'normal',
  collapse = false,
  flat = false,
  compact = false,
}: {
  sections: DocumentSection[]
  teamBuffOnly?: boolean
  hideDesc?: boolean
  hideHeader?: boolean | ((section: DocumentSection) => boolean)
  bgt?: CardBackgroundColor
  collapse?: boolean
  /** sections without their own card or padding, for a parent card that already frames them */
  flat?: boolean
  /** smaller section headers (narrow columns) */
  compact?: boolean
}) {
  const { data } = useContext(DataContext)
  if (!sections.length) return null
  const sectionDisplays = sections
    .map((s, i) => {
      // If we can't show this section, return null
      if (s.canShow && !data?.get(s.canShow).value) return null
      // If we are showing only teambuffs, and this section is not a teambuff, return null
      if (teamBuffOnly && !s.teamBuff) return null
      return (
        <SectionDisplay
          section={s}
          key={i}
          hideDesc={hideDesc}
          hideHeader={hideHeader}
          bgt={bgt}
          collapse={collapse}
          flat={flat}
          compact={compact}
        />
      )
    })
    .filter((s) => s)
  if (!sectionDisplays.length) return null
  return (
    <Box display="flex" flexDirection="column" gap={1}>
      {sectionDisplays}
    </Box>
  )
}

function SectionDisplay({
  section,
  hideDesc = false,
  hideHeader = false,
  bgt = 'normal',
  collapse = false,
  flat = false,
  compact = false,
}: {
  section: DocumentSection
  hideDesc?: boolean
  hideHeader?: boolean | ((section: DocumentSection) => boolean)
  bgt?: CardBackgroundColor
  collapse?: boolean
  flat?: boolean
  compact?: boolean
}) {
  if ('fields' in section) {
    return (
      <FieldsSectionDisplay
        section={section}
        hideDesc={hideDesc}
        hideHeader={hideHeader}
        bgt={bgt}
        flat={flat}
        compact={compact}
      />
    )
  } else if ('states' in section) {
    return (
      <ConditionalDisplay
        conditional={section}
        hideDesc={hideDesc}
        hideHeader={hideHeader}
        bgt={bgt}
        flat={flat}
        compact={compact}
      />
    )
  } /* if ("text" in section) */ else {
    return collapse ? (
      <TextSectionDisplayCollapse section={section} />
    ) : (
      <TextSectionDisplay section={section} />
    )
  }
}
function FieldsSectionDisplay({
  section,
  hideDesc,
  hideHeader,
  bgt = 'normal',
  flat = false,
  compact = false,
}: {
  section: IDocumentFields
  hideDesc?: boolean
  hideHeader?: boolean | ((section: DocumentSection) => boolean)
  bgt?: CardBackgroundColor
  flat?: boolean
  compact?: boolean
}) {
  const { data } = useContext(DataContext)
  if (!data) return null
  const content = (
    <>
      {!evalIfFunc(hideHeader, section) && section.header && (
        <HeaderDisplay
          header={section.header}
          hideDesc={hideDesc}
          hideDivider={section.fields.length === 0}
          compact={compact}
        />
      )}
      {/* the same padding as a conditional's group, so the stat lists of both line up */}
      {!!section.fields.length && (
        <Box
          sx={{
            p: flat ? 0 : 1.25,
            // all of its fields hidden: no empty padded strip either
            '&:has(> .MuiList-root:empty)': { display: 'none' },
          }}
        >
          <FieldsDisplay bgt={bgt} fields={section.fields} />
        </Box>
      )}
    </>
  )
  return flat ? (
    <Box>{content}</Box>
  ) : (
    <CardThemed bgt={bgt}>{content}</CardThemed>
  )
}

function TextSectionDisplay({
  section,
  sx,
}: {
  section: IDocumentText
  sx?: SxProps
}) {
  const { data } = useContext(DataContext)
  return <Box sx={sx}>{evalIfFunc(section.text, data)}</Box>
}
function TextSectionDisplayCollapse({
  section,
  sx,
}: {
  section: IDocumentText
  sx?: SxProps
}) {
  const { t } = useTranslation('ui')
  const { data } = useContext(DataContext)
  const [expanded, setExpanded] = useState(false)
  return (
    <Box
      onClick={() => setExpanded((e) => !e)}
      sx={{
        ...sx,
        cursor: 'pointer',
        '& .expand-arrow': { opacity: 0.6 },
        '&:hover .expand-arrow': { opacity: 1 },
      }}
    >
      <Fold
        collapsedSize={48}
        in={expanded}
        sx={{
          maskImage: expanded
            ? undefined
            : 'linear-gradient(to bottom, black 45%, transparent 100%)',
        }}
      >
        <div>{evalIfFunc(section.text, data)}</div>
      </Fold>
      {/* (its click reaches the text's own handler) */}
      <ButtonBase
        disableRipple
        className="expand-arrow"
        aria-expanded={expanded}
        aria-label={t('expandText', 'Full text')}
        sx={{
          display: 'flex',
          mx: 'auto',
          mt: -0.75,
          mb: -0.5,
          borderRadius: 1,
          transition: 'opacity .12s',
          '&.Mui-focusVisible': { opacity: 1, outline: '2px solid' },
        }}
      >
        <KeyboardArrowDownIcon
          sx={{
            fontSize: 20,
            transition: 'transform .2s',
            transform: expanded ? 'rotate(180deg)' : 'none',
          }}
        />
      </ButtonBase>
    </Box>
  )
}

export function HeaderDisplay({
  header,
  hideDesc,
  hideDivider,
  compact = false,
}: {
  header: IDocumentHeader
  hideDesc?: boolean
  hideDivider?: boolean | ((section: DocumentSection) => boolean)
  compact?: boolean
}) {
  const { data } = useContext(DataContext)
  const { icon: preicon, title, action } = header ?? {}
  const icon = evalIfFunc(preicon, data)
  const description = !hideDesc && evalIfFunc(header?.description, data)
  const displayTitle =
    hideDesc || !description ? (
      title
    ) : (
      <span>
        {title}{' '}
        <InfoTooltipInline title={<Typography>{description}</Typography>} />
      </span>
    )
  return (
    <>
      <CardHeaderCustom
        avatar={icon}
        title={displayTitle}
        action={action}
        compact={compact}
      />
      {!hideDivider && <Divider />}
    </>
  )
}
