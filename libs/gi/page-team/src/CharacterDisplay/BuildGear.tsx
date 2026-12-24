import {
  type ArtifactSlotKey,
  allArtifactSlotKeys,
  type CharacterKey,
  charKeyToLocCharKey,
  type LocationKey,
  type WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import {
  TeamCharacterContext,
  useArtifact,
  useDatabase,
  useEquippedInTeam,
  useWeapon,
} from '@genshin-optimizer/gi/db-ui'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import {
  ArtifactEditor,
  ArtifactFace,
  ArtifactSwapModal,
  BuildEditContext,
  EmptyGearFace,
  WeaponEditor,
  WeaponFace,
  WeaponSwapModal,
} from '@genshin-optimizer/gi/ui'
import { Suspense, useContext, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { GearTiles } from './GearTiles'
import { TeammatesGear } from './TeammatesGear'

/**
 * A build's weapon and pieces, changed in place: of the saved build `buildId` (each with the
 * other character who wears it now), else what the character wears
 */
export function BuildGear({
  buildId,
  weaponId,
  artifactIds,
}: {
  buildId?: string
  weaponId: string | undefined
  artifactIds: Record<ArtifactSlotKey, string | undefined>
}) {
  const database = useDatabase()
  const {
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  const { weaponUsedInTeamCharKey, artUsedInTeamCharKeys } = useEquippedInTeam(
    weaponId ?? '',
    artifactIds
  )
  const location = charKeyToLocCharKey(characterKey)
  const setWeapon = (id: string) => {
    if (buildId) database.builds.set(buildId, { weaponId: id })
    else database.weapons.set(id, { location })
  }
  const setArtifact = (slotKey: ArtifactSlotKey, id: string | null) => {
    if (buildId)
      database.builds.set(buildId, (build) => {
        build.artifactIds[slotKey] = id || undefined
      })
    else if (id) database.arts.set(id, { location })
    else {
      const worn = artifactIds[slotKey]
      if (worn) database.arts.set(worn, { location: '' })
    }
  }
  return (
    <BuildEditContext.Provider value={buildId ?? 'equipped'}>
      <GearTiles>
        <WeaponTile
          weaponTypeKey={getCharStat(characterKey).weaponType}
          id={weaponId}
          own={location}
          taken={!!buildId && !!weaponUsedInTeamCharKey}
          onChange={setWeapon}
        />
        {allArtifactSlotKeys.map((slotKey) => (
          <ArtifactTile
            key={slotKey}
            slotKey={slotKey}
            id={artifactIds[slotKey]}
            own={location}
            taken={!!buildId && !!artUsedInTeamCharKeys[slotKey]}
            onChange={(id) => setArtifact(slotKey, id)}
          />
        ))}
      </GearTiles>
      {!!buildId && (
        <TeammatesGear
          keys={[
            weaponUsedInTeamCharKey,
            ...Object.values(artUsedInTeamCharKeys),
          ]}
        />
      )}
    </BuildEditContext.Provider>
  )
}

/** What a change of a build's gear does, for its panel's ⓘ (`buildId`: a saved build) */
export function useGearScope(
  buildId: string | undefined,
  characterKey: CharacterKey
) {
  const { t } = useTranslation('page_team')
  if (buildId)
    return t(
      'scope.savedTip',
      'A change here changes this saved build only: no piece moves between characters.'
    )
  return charKeyToLocCharKey(characterKey) === 'Traveler'
    ? t(
        'scope.equippedTravelerTip',
        'A change here equips the piece, taking it from whoever has it equipped now. Every Traveler element shares this build.'
      )
    : t(
        'scope.equippedTip',
        'A change here equips the piece, taking it from whoever has it equipped now.'
      )
}

/** A piece: its stats, another one on click, its editor from the pencil */
function ArtifactTile({
  slotKey,
  id,
  own,
  taken,
  onChange,
}: {
  slotKey: ArtifactSlotKey
  id: string | undefined
  /** Whose build it is: only another wearer is shown */
  own: LocationKey
  taken: boolean
  onChange: (id: string | null) => void
}) {
  const { t } = useTranslation(['page_team', 'artifact'])
  const art = useArtifact(id)
  const [swapping, setSwapping] = useState(false)
  const [editing, setEditing] = useState(false)
  return (
    <>
      {art ? (
        <ArtifactFace
          art={art}
          wearer={art.location === own ? '' : art.location}
          taken={taken}
          label={t('gear.swapArtifact', {
            defaultValue: 'Change the {{slot}}',
            slot: t(`artifact:slotName.${slotKey}`),
          })}
          onClick={() => setSwapping(true)}
          onEdit={() => setEditing(true)}
        />
      ) : (
        <EmptyGearFace slotKey={slotKey} onClick={() => setSwapping(true)} />
      )}
      <Suspense fallback={null}>
        <ArtifactSwapModal
          artId={id ?? ''}
          slotKey={slotKey}
          show={swapping}
          onClose={() => setSwapping(false)}
          onChangeId={onChange}
        />
      </Suspense>
      <Suspense fallback={null}>
        <ArtifactEditor
          artifactIdToEdit={art && editing ? id : undefined}
          cancelEdit={() => setEditing(false)}
        />
      </Suspense>
    </>
  )
}

/** The weapon: as a piece's tile */
function WeaponTile({
  weaponTypeKey,
  id,
  own,
  taken,
  onChange,
}: {
  weaponTypeKey: WeaponTypeKey
  id: string | undefined
  /** Whose build it is: only another wearer is shown */
  own: LocationKey
  taken: boolean
  onChange: (id: string) => void
}) {
  const { t } = useTranslation('page_team')
  const weapon = useWeapon(id)
  const [swapping, setSwapping] = useState(false)
  const [editing, setEditing] = useState(false)
  return (
    <>
      {weapon ? (
        <WeaponFace
          weapon={weapon}
          wearer={weapon.location === own ? '' : weapon.location}
          taken={taken}
          label={t('gear.swapWeapon', 'Change the weapon')}
          onClick={() => setSwapping(true)}
          onEdit={() => setEditing(true)}
        />
      ) : (
        <EmptyGearFace
          weaponTypeKey={weaponTypeKey}
          onClick={() => setSwapping(true)}
        />
      )}
      <Suspense fallback={null}>
        <WeaponSwapModal
          weaponId={id ?? ''}
          weaponTypeKey={weaponTypeKey}
          show={swapping}
          onClose={() => setSwapping(false)}
          onChangeId={onChange}
        />
      </Suspense>
      <Suspense fallback={null}>
        <WeaponEditor
          weaponId={weapon && editing ? weapon.id : ''}
          footer
          onClose={() => setEditing(false)}
        />
      </Suspense>
    </>
  )
}
