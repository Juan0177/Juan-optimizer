import FavoriteIcon from '@mui/icons-material/Favorite'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import type {
  AutocompleteProps,
  ChipProps,
  ChipPropsColorOverrides,
  Palette,
  PaletteColor,
  TextFieldProps,
} from '@mui/material'
import {
  Autocomplete,
  Box,
  Chip,
  ListItemIcon,
  MenuItem,
  Skeleton,
  TextField,
  useTheme,
} from '@mui/material'
import type { ReactNode } from 'react'
import { Suspense, useMemo } from 'react'
import { ColorText } from './ColorText'
import { useAutocompleteTexts } from './useAutocompleteTexts'
/**
 * NOTE: the rationale behind toImg/toExlabel/toExItemLabel, is because `options` needs to be serializable, and having JSX in there will disrupt seralizability.
 */
export type GeneralAutocompleteOption<T extends string> = {
  key: T
  label: string
  grouper?: string | number
  color?: keyof Palette
  favorite?: boolean
  alternateNames?: string[]
}
type GeneralAutocompletePropsBase<T extends string> = {
  label?: string
  toImg: (v: T) => JSX.Element | undefined
  toExItemLabel?: (v: T) => ReactNode
  toExLabel?: (v: T) => ReactNode
  chipProps?: Partial<ChipProps>
  textFieldProps?: Partial<TextFieldProps>
}
/** A line of the list: its picture and name, then what it has, such as how many of them there are */
function OptionLine<T extends string>({
  option: { label, color, favorite },
  chosen,
  picture,
  extra,
}: {
  option: GeneralAutocompleteOption<T>
  chosen: boolean
  picture: ReactNode
  extra: ReactNode
}) {
  return (
    <>
      <ListItemIcon>{picture}</ListItemIcon>
      <Suspense fallback={<Skeleton variant="text" width={100} />}>
        <Box
          component="span"
          sx={{
            flex: '1 1 auto',
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
          }}
        >
          <ColorText
            color={color}
            sx={{ fontWeight: chosen ? 700 : undefined }}
          >
            {label}
          </ColorText>
          {!!favorite && (
            <FavoriteIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
          )}
        </Box>
        {extra !== undefined && (
          <Box
            component="span"
            sx={{
              flexShrink: 0,
              ml: 1.5,
              color: 'text.secondary',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {extra}
          </Box>
        )}
      </Suspense>
    </>
  )
}
export type GeneralAutocompleteProps<T extends string> =
  GeneralAutocompletePropsBase<T> & {
    valueKey: T | null
    onChange: (v: T | null) => void
  } & Omit<
      AutocompleteProps<GeneralAutocompleteOption<T>, false, boolean, false>,
      | 'renderInput'
      | 'isOptionEqualToValue'
      | 'renderOption'
      | 'onChange'
      | 'value'
    >
export function GeneralAutocomplete<T extends string>({
  options,
  valueKey,
  label,
  onChange,
  toImg,
  toExItemLabel,
  toExLabel,
  textFieldProps,
  ...acProps
}: GeneralAutocompleteProps<T>) {
  const texts = useAutocompleteTexts()
  const value = options.find((o) => o.key === valueKey)
  const theme = useTheme()
  return (
    <Autocomplete
      {...texts}
      autoHighlight
      options={options}
      value={value ?? null}
      onChange={(_event, newValue, _reason) => onChange(newValue?.key ?? null)}
      isOptionEqualToValue={(option, value) => option.key === value?.key}
      renderInput={(params) => {
        const variant = value?.color
        const color = variant
          ? (theme.palette[variant] as PaletteColor | undefined)?.main
          : undefined
        const valueKey = value?.key
        const { InputLabelProps, InputProps, inputProps, ...restParams } =
          params
        return (
          <TextField
            {...restParams}
            label={label}
            {...(textFieldProps as TextFieldProps)}
            InputProps={{
              ...InputProps,
              startAdornment:
                typeof valueKey === 'string' ? toImg(valueKey) : undefined,
            }}
            inputProps={{
              ...inputProps,
              ...textFieldProps?.inputProps,
              autoComplete: 'new-password', // disable autocomplete and autofill
              style: { color },
            }}
          />
        )
      }}
      renderOption={(props, option) => {
        // https://stackoverflow.com/a/75968316
        const { key, ...rest } =
          props as React.HTMLAttributes<HTMLLIElement> & { key: string }
        return (
          <MenuItem
            value={option.key}
            sx={{ whiteSpace: 'normal' }}
            key={key}
            {...rest}
          >
            <OptionLine
              option={option}
              chosen={option.key === value?.key}
              picture={toImg(option.key)}
              extra={toExItemLabel?.(option.key)}
            />
          </MenuItem>
        )
      }}
      filterOptions={(options, { inputValue }) =>
        options.filter(
          (opt) =>
            opt.label.toLowerCase().includes(inputValue.toLowerCase()) ||
            opt.alternateNames?.some((name) =>
              name.toLowerCase().includes(inputValue.toLowerCase())
            )
        )
      }
      {...acProps}
    />
  )
}
export type GeneralAutocompleteMultiProps<T extends string> =
  GeneralAutocompletePropsBase<T> & {
    valueKeys: T[]
    onChange: (v: T[]) => void
    /** The search of a list's toolbar: one line with this in it, its label only read out */
    placeholder?: string
    /** The chosen ones as their pictures alone */
    pictureTags?: boolean
  } & Omit<
      AutocompleteProps<GeneralAutocompleteOption<T>, true, true, false>,
      | 'renderInput'
      | 'isOptionEqualToValue'
      | 'renderOption'
      | 'onChange'
      | 'value'
    >
/** As high as the other controls of a toolbar, with small chips */
const toolbarSx = {
  '& .MuiInputBase-root.MuiInputBase-sizeSmall': {
    flexWrap: 'nowrap',
    height: 36,
    py: '2px',
    pl: '14px',
    fontSize: '0.875rem',
  },
  '& .MuiInputBase-root.MuiInputBase-sizeSmall .MuiInputBase-input': {
    py: '4px',
  },
  '& .MuiChip-root': { height: 26, minWidth: 0, m: 0, mr: '4px' },
} as const
/** Its list has room for the names, however narrow the field is */
const toolbarListProps = {
  popper: {
    placement: 'bottom-start',
    sx: { minWidth: 'min(340px, calc(100vw - 16px))' },
  },
} as const
export function GeneralAutocompleteMulti<T extends string>({
  options,
  valueKeys: keys,
  label,
  placeholder,
  pictureTags = false,
  onChange,
  toImg,
  toExItemLabel,
  toExLabel,
  chipProps,
  textFieldProps,
  sx,
  ...acProps
}: GeneralAutocompleteMultiProps<T>) {
  const texts = useAutocompleteTexts()
  const value = useMemo(
    () =>
      keys
        .map((k) => options.find((o) => o.key === k))
        .filter((o) => o) as unknown as GeneralAutocompleteOption<T>[],
    [options, keys]
  )
  return (
    <Autocomplete
      {...texts}
      autoHighlight
      options={options}
      multiple
      disableCloseOnSelect
      value={value}
      sx={[!!placeholder && toolbarSx, ...(Array.isArray(sx) ? sx : [sx])]}
      slotProps={placeholder ? toolbarListProps : undefined}
      onChange={(_event, newValue, reason) => {
        if (reason === 'clear') return onChange([])
        return newValue !== null && onChange(newValue.map((v) => v.key))
      }}
      isOptionEqualToValue={(option, value) => option.key === value.key}
      renderInput={(params) => (
        <TextField
          {...params}
          {...(textFieldProps as TextFieldProps)}
          label={placeholder ? undefined : label}
          placeholder={keys.length ? undefined : placeholder}
          InputProps={{
            ...params.InputProps,
            ...(placeholder &&
              !keys.length && {
                startAdornment: (
                  <SearchRoundedIcon
                    sx={{ fontSize: 19, mr: 0.5, color: 'text.secondary' }}
                  />
                ),
              }),
          }}
          inputProps={{
            ...params.inputProps,
            autoComplete: 'new-password', // disable autocomplete and autofill
            'aria-label': placeholder && label,
          }}
        />
      )}
      renderOption={(props, option) => {
        const { key: _, ...rest } =
          props as React.HTMLAttributes<HTMLLIElement> & { key: string }
        return (
          <MenuItem
            value={option.key}
            sx={{ whiteSpace: 'normal' }}
            key={option.key}
            {...rest}
          >
            <OptionLine
              option={option}
              chosen={keys.includes(option.key)}
              picture={toImg(option.key)}
              extra={toExItemLabel?.(option.key)}
            />
          </MenuItem>
        )
      }}
      renderTags={(selected, getTagProps) => {
        // (a toolbar's stays on one line: the list marks all of them)
        const shown =
          placeholder && !pictureTags ? selected.slice(0, 1) : selected
        return (
          <>
            {shown.map(({ key, label, color: variant }, index) => (
              <Chip
                {...chipProps}
                {...getTagProps({ index })}
                key={`${index}${key}${label}`}
                icon={toImg(key)}
                {...(pictureTags
                  ? {
                      title: label,
                      'aria-label': label,
                      sx: { '& .MuiChip-label': { width: 0, p: 0, mr: 0.5 } },
                    }
                  : {
                      label: toExLabel ? (
                        <span>
                          {label} {toExLabel(key)}
                        </span>
                      ) : (
                        label
                      ),
                    })}
                color={variant as keyof ChipPropsColorOverrides}
              />
            ))}
            {selected.length > shown.length && (
              <Box
                component="span"
                sx={{
                  flexShrink: 0,
                  mr: 0.5,
                  fontSize: 13,
                  color: 'text.secondary',
                }}
              >
                +{selected.length - shown.length}
              </Box>
            )}
          </>
        )
      }}
      filterOptions={(options, { inputValue }) =>
        options.filter(
          (opt) =>
            opt.label.toLowerCase().includes(inputValue.toLowerCase()) ||
            opt.alternateNames?.some((name) =>
              name.toLowerCase().includes(inputValue.toLowerCase())
            )
        )
      }
      {...acProps}
    />
  )
}
