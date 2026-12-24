import { useForceUpdate } from '@genshin-optimizer/common/react-util'
import { notEmpty, objMap } from '@genshin-optimizer/common/util'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  ICachedWeapon,
  LoadoutDatum,
} from '@genshin-optimizer/gi/db'
import {
  TeamCharacterContext,
  useDatabase,
  useDBMeta,
  useTeam,
} from '@genshin-optimizer/gi/db-ui'
import type { ICharacter } from '@genshin-optimizer/gi/good'
import type { CharBundle } from '@genshin-optimizer/gi/sheets'
import { getCharDataBundle } from '@genshin-optimizer/gi/sheets'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import type { Data } from '@genshin-optimizer/gi/wr'
import { getBuildTcArtifactData } from '@genshin-optimizer/gi/wr'
import { useContext, useDeferredValue, useEffect, useMemo } from 'react'
import { BuffsByHandContext } from '../context'
import type { TeamData } from '../type/TeamData'
import { followMemberPages, memberPageOf } from './memberPage'

type TeamDataBundle = {
  teamData: Partial<Record<CharacterKey, Data[]>>
  teamBundle: Partial<Record<CharacterKey, CharBundle>>
  /** Who is on the field */
  activeKey: CharacterKey
}

export function useTeamData(
  mainStatAssumptionLevel = 0,
  overrideArt?: ICachedArtifact[] | Data,
  overrideWeapon?: ICachedWeapon
): TeamData | undefined {
  const { teamId, teamCharId: overrideTeamCharId } =
    useContext(TeamCharacterContext)
  const byHand = useContext(BuffsByHandContext)
  return useTeamDataNoContext(
    teamId,
    overrideTeamCharId,
    mainStatAssumptionLevel,
    overrideArt,
    overrideWeapon,
    byHand
  )
}
export function useTeamDataNoContext(
  teamId: string,
  overrideTeamCharId: string,
  mainStatAssumptionLevel = 0,
  overrideArt?: ICachedArtifact[] | Data,
  overrideWeapon?: ICachedWeapon,
  /** With the buffs set by hand for that member's Optimize tab */
  byHand = false
): TeamData | undefined {
  const database = useDatabase()
  const [dbDirty, setDbDirty] = useForceUpdate()
  const dbDirtyDeferred = useDeferredValue(dbDirty)
  const { gender } = useDBMeta()
  const { loadoutData } = useTeam(teamId) ?? {
    loadoutData: [] as Array<LoadoutDatum | undefined>,
  }
  const data = useMemo(
    () =>
      dbDirtyDeferred &&
      getTeamDataCalc(
        database,
        teamId,
        gender,
        overrideTeamCharId,
        mainStatAssumptionLevel,
        overrideArt,
        overrideWeapon,
        undefined,
        byHand
      ),
    [
      dbDirtyDeferred,
      gender,
      teamId,
      database,
      mainStatAssumptionLevel,
      overrideTeamCharId,
      overrideArt,
      overrideWeapon,
      byHand,
    ]
  )

  useEffect(() => {
    if (!teamId) return undefined
    // (Team optimize's settings are saved on the team and change often, a click at a time: they,
    // its name and its edit time are no part of its data, but for what the rotation makes of the
    // open member's buffs)
    const openKey = database.teamChars.get(overrideTeamCharId)?.key
    const dataOf = () => {
      const {
        teamOpt: _teamOpt,
        lastEdit: _lastEdit,
        name: _name,
        description: _description,
        rotationDocuments: _rotationDocuments,
        equipmentUndo: _equipmentUndo,
        savedOptimization: _savedOptimization,
        buffsByHand: _buffsByHand,
        ...data
      } = database.teams.get(teamId) ?? {}
      const page =
        openKey &&
        memberPageOf(database, teamId, openKey, byHand ? undefined : [])
      return JSON.stringify([
        data,
        page && [page.conditionals, page.teamConditional, page.onField],
      ])
    }
    let last = dataOf()
    const onChange = () => {
      const next = dataOf()
      if (next === last) return
      last = next
      setDbDirty()
    }
    const unfollow = [
      database.teams.follow(teamId, onChange),
      followMemberPages(database, teamId, onChange),
    ]
    return () => {
      for (const stop of unfollow) stop()
    }
  }, [teamId, overrideTeamCharId, byHand, setDbDirty, database])

  useEffect(() => {
    if (!dbDirty) return () => {}
    const unfollowTeamChars = loadoutData.map((loadoutDatum) => {
      if (!loadoutDatum) return () => {}
      const unfollowTeamChar = database.teamChars.follow(
        loadoutDatum.teamCharId,
        setDbDirty
      )
      const unfollowChar = database.teamChars.followChar(
        loadoutDatum.teamCharId,
        setDbDirty
      )
      const unfollowBuild = database.teams.followLoadoutDatum(
        loadoutDatum,
        setDbDirty
      )
      return () => {
        unfollowTeamChar()
        unfollowChar()
        unfollowBuild()
      }
    })

    return () => {
      unfollowTeamChars.forEach((unfollow) => unfollow())
    }
  }, [dbDirty, database, loadoutData, setDbDirty])

  return data
}

export function getTeamDataCalc(
  database: ArtCharDatabase,
  teamId: string | '',
  gender: GenderKey,
  overrideTeamCharId: string,
  mainStatAssumptionLevel = 0,
  overrideArt?: ICachedArtifact[] | Data,
  overrideWeapon?: ICachedWeapon,
  overrideChar?: Omit<ICharacter, 'key'>,
  byHand = false
): TeamData | undefined {
  const bundle = getTeamData(
    database,
    teamId,
    overrideTeamCharId,
    mainStatAssumptionLevel,
    overrideArt,
    overrideWeapon,
    overrideChar,
    byHand
  )
  if (!bundle) return undefined
  const { teamData, teamBundle, activeKey } = bundle

  const calcData = uiDataForTeam(teamData, gender, activeKey)

  const data = objMap(calcData, (obj, ck) => {
    const { data: _, ...rest } = teamBundle[ck]!
    return { ...obj, ...rest }
  })
  return data
}

export function getTeamData(
  database: ArtCharDatabase,
  teamId: string | '',
  activeTeamCharId: string,
  mainStatAssumptionLevel = 0,
  // OverrideArt/overrideWeapon is only applied to the teamchar of activeTeamCharId
  overrideArt?: ICachedArtifact[] | Data,
  overrideWeapon?: ICachedWeapon,
  overrideChar?: Omit<ICharacter, 'key'>,
  byHand = false
): TeamDataBundle | undefined {
  if (!teamId) return undefined
  const team = database.teams.get(teamId)
  const activeChar = database.teams.getActiveTeamChar(teamId)
  if (!team || !activeChar) return undefined
  const { loadoutData, enemyOverride } = team
  // (the open member's pages: the team as its hits meet it)
  const openKey = loadoutData.some((d) => d?.teamCharId === activeTeamCharId)
    ? database.teamChars.get(activeTeamCharId)?.key
    : undefined
  const page =
    openKey && memberPageOf(database, teamId, openKey, byHand ? undefined : [])
  const teamConditional = page ? page.teamConditional : team.conditional
  const teamBundleArr = loadoutData
    .map((loadoutDatum) => {
      if (!loadoutDatum) return undefined
      const { teamCharId, buildType, buildTcId } = loadoutDatum
      const teamChar = database.teamChars.get(teamCharId)
      if (!teamChar) return undefined
      const {
        key: characterKey,
        infusionAura,
        customMultiTargets,
        conditional,
        bonusStats,
        hitMode,
        reaction,
      } = teamChar
      const dbChar = database.chars.get(characterKey)
      if (!dbChar) return undefined

      const isActiveTeamChar = teamCharId === activeTeamCharId

      let char: Omit<ICharacter, 'key'> = dbChar
      if (overrideChar && isActiveTeamChar) char = overrideChar
      // tcbuild override
      else if (buildType === 'tc' && buildTcId) {
        const tcchar = database.buildTcs.get(buildTcId)!.character
        if (tcchar) char = tcchar
      }

      const { level, constellation, ascension, talent } = char

      const weapon = (() => {
        if (overrideWeapon && isActiveTeamChar) return overrideWeapon
        return database.teams.getLoadoutWeapon(loadoutDatum)
      })()
      const arts = (() => {
        if (overrideArt && isActiveTeamChar) return overrideArt
        if (buildType === 'tc' && buildTcId)
          return getBuildTcArtifactData(database.buildTcs.get(buildTcId)!)
        return Object.values(
          database.teams.getLoadoutArtifacts(loadoutDatum)
        ).filter(notEmpty) as ICachedArtifact[]
      })()
      const mainLevel = (() => {
        if (mainStatAssumptionLevel && isActiveTeamChar)
          return mainStatAssumptionLevel
        return 0
      })()

      return getCharDataBundle(
        database,
        isActiveTeamChar, // only true for the "main character"?
        mainLevel,
        {
          key: characterKey,
          level,
          constellation,
          ascension,
          talent,

          infusionAura,
          customMultiTargets,
          conditional: {
            ...(page ? page.conditionals[characterKey] : conditional),
            ...teamConditional,
          },
          bonusStats,

          enemyOverride,
          hitMode,
          reaction,
        },
        weapon,
        arts
      )
    })
    .filter((bundle) => bundle) as CharBundle[]

  const teamBundle = Object.fromEntries(
    (teamBundleArr.filter((b) => b) as CharBundle[]).map((bundle) => [
      bundle.character.key,
      bundle,
    ])
  )
  const teamData = objMap(teamBundle, ({ data }) => data)
  return { teamData, teamBundle, activeKey: page?.onField ?? activeChar.key }
}
