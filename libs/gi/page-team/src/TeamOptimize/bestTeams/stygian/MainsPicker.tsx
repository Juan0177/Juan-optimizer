// juanlab: three teams for Stygian Onslaught, the on-field characters: three to six
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { CharacterSingleSelectionModal } from '@genshin-optimizer/gi/ui'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import { Box, ButtonBase, Skeleton } from '@mui/material'
import { Suspense, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from '../../MemberAvatar'
import { focusSx, hairline, quickSx, tokens } from '../../ui'
import type { PickerCharacter } from '../CharacterPicker'
import { ConstellationButton } from '../ConstellationButton'
import { characterName, OneLineName } from '../characterName'
import { Field } from '../DialogParts'
import type { ChosenConstellations } from '../memberSource'
import { SourceChip } from '../SourceChip'
import { addMain, MAX_MAINS, MIN_MAINS } from './mainsChoice'

const HEIGHT = 36
const buttonSx = {
  ...quickSx,
  ...focusSx,
  flexShrink: 0,
  width: HEIGHT,
  height: HEIGHT,
  borderRadius: tokens.radius.control,
  color: 'text.secondary',
  '&:hover': { color: 'text.primary', bgcolor: 'action.hover' },
  '&.Mui-disabled': { opacity: 0.4 },
} as const

/** Skeleton until the characters are read (`characters` absent) */
export function MainsPicker({
  mains,
  characters,
  constellations = {},
  disabled,
  noteId,
  onChange,
  onConstellation,
}: {
  mains: readonly CharacterKey[]
  /** Every character, with whether it joins with its real build */
  characters: readonly PickerCharacter[] | undefined
  /** Those chosen, over the characters' own */
  constellations?: ChosenConstellations
  disabled: boolean
  /** The id of the line that says what is missing, for the control it holds off */
  noteId?: string
  onChange: (mains: CharacterKey[]) => void
  /** Of one without a real build; absent: not to be chosen here */
  onConstellation?: (key: CharacterKey, constellation: number) => void
}) {
  const { t } = useTranslation(['juanlab', 'charNames_gen'])
  const { gender } = useDBMeta()
  const [picking, setPicking] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const label = t('bestTeams.stygian.mains')
  const full = mains.length >= MAX_MAINS
  // (one that cannot join does not count)
  const isOut = (key: CharacterKey) =>
    characters?.find((c) => c.characterKey === key)?.made === false
  const few = !!characters && mains.filter((k) => !isOut(k)).length < MIN_MAINS
  const remove = (key: CharacterKey) => {
    // (the button goes with the character: the focus goes to the one before, else to Add)
    const buttons = [
      ...(list.current?.querySelectorAll<HTMLElement>('button') ?? []),
    ]
    const at = mains.indexOf(key)
    ;(at > 0 ? buttons[at - 1] : buttons.at(-1))?.focus()
    onChange(mains.filter((k) => k !== key))
  }
  return (
    <Field
      label={label}
      warning={few}
      note={
        few ? (
          <span id={noteId}>
            {t('bestTeams.stygian.needMains', { n: MIN_MAINS })}
          </span>
        ) : (
          full && t('bestTeams.stygian.mainsFull', { n: MAX_MAINS })
        )
      }
    >
      <Box
        ref={list}
        role="group"
        aria-label={label}
        aria-busy={!characters}
        sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}
      >
        {characters ? (
          mains.map((key) => {
            const name = characterName(t, key, gender)
            const of = characters.find((c) => c.characterKey === key)
            return (
              <Box
                key={key}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                  height: HEIGHT,
                  minWidth: 0,
                  maxWidth: '100%',
                  pl: 0.75,
                  boxSizing: 'border-box',
                  border: hairline,
                  borderRadius: tokens.radius.control,
                  fontSize: 13.5,
                  fontWeight: 600,
                  ...(disabled && { opacity: 0.6 }),
                }}
              >
                <MemberAvatar characterKey={key} size={24} />
                <OneLineName characterKey={key} name={name} />
                {of &&
                  (of.built || !onConstellation ? (
                    <SourceChip
                      own={of.built}
                      saved={of.savedTc}
                      made={of.made}
                    />
                  ) : (
                    <ConstellationButton
                      name={name}
                      own={of.constellation}
                      value={constellations[key] ?? of.constellation}
                      disabled={disabled}
                      onChange={(c) => onConstellation(key, c)}
                      sx={[
                        focusSx,
                        {
                          height: 28,
                          flexShrink: 0,
                          borderRadius: tokens.radius.control,
                        },
                      ]}
                    >
                      <SourceChip
                        own={false}
                        constellation={constellations[key] ?? of.constellation}
                        chosen={constellations[key] !== undefined}
                      />
                    </ConstellationButton>
                  ))}
                <ButtonBase
                  disabled={disabled}
                  aria-label={t('bestTeams.stygian.removeMain', { name })}
                  onClick={() => remove(key)}
                  sx={{ ...buttonSx, width: 32, height: '100%' }}
                >
                  <CloseRoundedIcon sx={{ fontSize: 16 }} />
                </ButtonBase>
              </Box>
            )
          })
        ) : (
          <Skeleton variant="rounded" width={240} height={HEIGHT} />
        )}
        {/* (never `disabled` for being full: it may have just had the focus) */}
        <ButtonBase
          disabled={disabled || !characters}
          aria-disabled={full || undefined}
          aria-haspopup="dialog"
          aria-label={t('bestTeams.stygian.addMain')}
          title={t('bestTeams.stygian.addMain')}
          onClick={() => !full && setPicking(true)}
          sx={{
            ...buttonSx,
            border: `1px dashed ${tokens.hairlineStrong}`,
            ...(full && { opacity: 0.4, cursor: 'default' }),
          }}
        >
          <AddRoundedIcon sx={{ fontSize: 20 }} />
        </ButtonBase>
      </Box>
      <Suspense fallback={null}>
        <CharacterSingleSelectionModal
          show={picking}
          onHide={() => setPicking(false)}
          onSelect={(key) => {
            setPicking(false)
            onChange(addMain(mains, key))
          }}
          teamKeys={mains}
        />
      </Suspense>
    </Field>
  )
}
