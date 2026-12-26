import type { CardBackgroundColor } from '@genshin-optimizer/common/ui'
import {
  CardHeaderCustom,
  CardThemed,
  InfoTooltipInline,
} from '@genshin-optimizer/common/ui'
import { evalIfFunc } from '@genshin-optimizer/common/util'
import type {
  DocumentSection,
  IDocumentFields,
  IDocumentHeader,
  IDocumentText,
} from '@genshin-optimizer/gi/sheets'
import { Box, Divider, Typography } from '@mui/material'
import { useContext } from 'react'
import { DataContext } from '../../context'
import { ConditionalDisplay } from '../conditional/ConditionalDisplay'
import { FieldsDisplay } from './FieldDisplay'

export function DocumentDisplay({
  sections,
  teamBuffOnly,
  hideDesc = false,
  hideHeader = false,
  bgt = 'normal',
  flat = false,
  compact = false,
}: {
  sections: DocumentSection[]
  teamBuffOnly?: boolean
  hideDesc?: boolean
  hideHeader?: boolean | ((section: DocumentSection) => boolean)
  bgt?: CardBackgroundColor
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
  flat = false,
  compact = false,
}: {
  section: DocumentSection
  hideDesc?: boolean
  hideHeader?: boolean | ((section: DocumentSection) => boolean)
  bgt?: CardBackgroundColor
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
    return <TextSectionDisplay section={section} />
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
    <Box className="sheet-group">{content}</Box>
  ) : (
    <CardThemed bgt={bgt}>{content}</CardThemed>
  )
}

function TextSectionDisplay({ section }: { section: IDocumentText }) {
  const { data } = useContext(DataContext)
  return <Box className="sheet-text">{evalIfFunc(section.text, data)}</Box>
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
        className="sheet-header"
        avatar={icon}
        title={displayTitle}
        action={action}
        compact={compact}
      />
      {!hideDivider && <Divider />}
    </>
  )
}
