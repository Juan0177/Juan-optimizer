import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined'
import ViewModuleRoundedIcon from '@mui/icons-material/ViewModuleRounded'
import ViewWeekOutlinedIcon from '@mui/icons-material/ViewWeekOutlined'
import { startTransition } from 'react'
import { useTranslation } from 'react-i18next'
import { useResultView } from './resultView'
import { Segmented } from './ui'

/** How results are laid out (compact, tiles or the sheet): one choice for both tabs, kept */
export function ResultLayoutSwitch() {
  const { t } = useTranslation('page_team')
  const [resultView, setResultView] = useResultView()
  return (
    <Segmented
      size="small"
      aria-label={t('teamOpt.result.layout', 'Layout')}
      value={resultView}
      onChange={(view) => startTransition(() => setResultView(view))}
      options={[
        {
          value: 'compact',
          label: <ViewWeekOutlinedIcon sx={{ fontSize: 17 }} />,
          ariaLabel: t('teamOpt.result.layoutCompact', 'Compact'),
          tip: t(
            'teamOpt.result.layoutCompactTip',
            'Compact: every build side by side'
          ),
        },
        {
          value: 'tiles',
          label: <ViewModuleRoundedIcon sx={{ fontSize: 17 }} />,
          ariaLabel: t('teamOpt.result.layoutTiles', 'Tiles'),
          tip: t(
            'teamOpt.result.layoutTilesTip',
            'Tiles: the builds with their art'
          ),
        },
        {
          value: 'sheet',
          label: <TableChartOutlinedIcon sx={{ fontSize: 16 }} />,
          ariaLabel: t('teamOpt.result.layoutSheet', 'Sheet'),
          tip: t(
            'teamOpt.result.layoutSheetTip',
            'Sheet: the result as a theorycrafting table'
          ),
        },
      ]}
    />
  )
}
