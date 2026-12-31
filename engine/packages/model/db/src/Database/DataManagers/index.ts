import type { ICachedArtifact, ICachedSubstat } from './ArtifactDataManager'
import { cachedArtifact, validateArtifact } from './ArtifactDataManager'
import type { BuildTc, BuildTcArtifactSlot } from './BuildTcDataManager'
import { initCharTC, toBuildTc } from './BuildTcDataManager'

export type {
  BuildTcOrigin,
  BuildTcPiece,
  DirectStatKey,
  DirectStats,
} from './BuildTcDataManager'
export {
  buildTcKind,
  buildTcOrigins,
  buildTcPieces,
  directStatKeys,
  directStatsSchema,
  wornSlots,
} from './BuildTcDataManager'
export { restorePreviousBuild } from './teamLoadouts'

import type { BonusStats } from './bonusStats'
import type { ICachedCharacter } from './CharacterDataManager'
import type { CustomMultiTarget, CustomTarget } from './CustomMultiTarget'
import {
  initCustomMultiTarget,
  initCustomTarget,
  MAX_DESC_LENGTH,
  MAX_NAME_LENGTH,
  validateCustomMultiTarget,
} from './CustomMultiTarget'
import type { GeneratedBuild } from './GeneratedBuildListDataManager'
import type {
  ArtSetExclusion,
  ArtSetExclusionKey,
  ArtSetRuleKey,
  OptConfig,
  StatFilterSetting,
  StatFilters,
  TeamRotationScope,
} from './OptConfigDataManager'
import {
  allArtifactSetExclusionKeys,
  artSetRuleKeys,
  forcedSet,
  handleArtSetExclusion,
  isSetRule,
  maxBuildsToShowList,
  teamRotationScope,
  teamRotationTargets,
  withForcedSet,
} from './OptConfigDataManager'
import type {
  PandoArtIds,
  PandoGeneratedBuild,
  PandoGeneratedBuildList,
} from './PandoGeneratedBuildListDataManager'
import type {
  PandoOptConfig,
  PandoStatFilter,
  PandoStatFilterStatKey,
  PandoStatFilterStatQtKey,
  PandoStatFilters,
  PandoStatFilterTag,
} from './PandoOptConfigDataManager'
import {
  newPandoStatFilterTag,
  pandoMaxBuildsToShowDefault,
  pandoMaxBuildsToShowList,
  pandoStatFilterStatKeys,
  pandoStatFilterStatQtKeys,
} from './PandoOptConfigDataManager'
import type {
  PandoCritModeKey,
  PandoMember,
  PandoTeam,
  PandoTeamConditional,
  PandoTeammateMember,
  PandoTeammates,
} from './PandoTeamDataManager'
import {
  initialPandoTeam,
  isPandoTeamCharacterKey,
  pandoCritModeKeys,
  pandoMembers,
  pandoTeammateMembers,
  pandoTeamSrcKeys,
} from './PandoTeamDataManager'
import type {
  ArtifactData,
  LoadoutDataExportSetting,
  LoadoutDatum,
  LoadoutExportSetting,
  PreviousBuild,
  Team,
} from './Team'
import { defLoadoutExportSetting } from './Team'
import type { TeamCharacter } from './TeamCharacterDataManager'
import type {
  CustomEnemy,
  EnemyOverride,
  InnateAura,
  TeamEnemy,
  TeamFightSettings,
} from './TeamEnemy'
import {
  blastShieldKeys,
  innateAuraKeys,
  isInnateAura,
  keepCustomEnemy,
  MAX_ENEMY_HP,
  restoreCustomEnemy,
  validateEnemyOverride,
  validateFightSettings,
  validateTeamEnemy,
} from './TeamEnemy'
import type {
  TeamEnergyCritHit,
  TeamEnergyEvent,
  TeamEnergyTimeline,
  TeamEnergyTrace,
} from './TeamEnergyTimeline'
import type {
  TeamOpt,
  TeamOptAttack,
  TeamOptBuffLimit,
  TeamOptBuffOwner,
  TeamOptBuffRef,
  TeamOptBuffState,
  TeamOptEnergyCalculator,
  TeamOptEnergyMember,
  TeamOptEnergyRotationField,
  TeamOptKqm,
  TeamOptLockedMains,
  TeamOptLockedWeapon,
  TeamOptOpeningEnergy,
} from './TeamOpt'
import {
  defaultTeamOptKqm,
  initTeamOpt,
  initTeamOptAttack,
  TEAM_OPT_MAX_ATTACKS,
  teamOptEnergyRotationFields,
} from './TeamOpt'
import { keepOnField, onFieldByHand } from './teamAttacks'
import { validateTeamOpt } from './teamOptSchema'

export type { RotationDocumentField } from './Team'

import type { TeamRotation } from './TeamRotation'
import {
  applyTeamRotation,
  parseTeamRotation,
  TEAM_ROTATION_TYPE,
  teamRotationExport,
} from './TeamRotation'
import type { ICachedWeapon } from './WeaponDataManager'
import {
  defaultInitialWeapon,
  defaultInitialWeaponKey,
  initialWeapon,
} from './WeaponDataManager'

export type {
  ArtifactData,
  ArtSetExclusion,
  ArtSetExclusionKey,
  ArtSetRuleKey,
  BonusStats,
  BuildTc,
  BuildTcArtifactSlot,
  CustomEnemy,
  CustomMultiTarget,
  CustomTarget,
  EnemyOverride,
  GeneratedBuild,
  ICachedArtifact,
  ICachedCharacter,
  ICachedSubstat,
  ICachedWeapon,
  InnateAura,
  LoadoutDataExportSetting,
  LoadoutDatum,
  LoadoutExportSetting,
  OptConfig,
  PandoArtIds,
  PandoCritModeKey,
  PandoGeneratedBuild,
  PandoGeneratedBuildList,
  PandoMember,
  PandoOptConfig,
  PandoStatFilter,
  PandoStatFilterStatKey,
  PandoStatFilterStatQtKey,
  PandoStatFilters,
  PandoStatFilterTag,
  PandoTeam,
  PandoTeamConditional,
  PandoTeammateMember,
  PandoTeammates,
  PreviousBuild,
  StatFilterSetting,
  StatFilters,
  Team,
  TeamCharacter,
  TeamEnemy,
  TeamEnergyCritHit,
  TeamEnergyEvent,
  TeamEnergyTimeline,
  TeamEnergyTrace,
  TeamFightSettings,
  TeamOpt,
  TeamOptAttack,
  TeamOptBuffLimit,
  TeamOptBuffOwner,
  TeamOptBuffRef,
  TeamOptBuffState,
  TeamOptEnergyCalculator,
  TeamOptEnergyMember,
  TeamOptEnergyRotationField,
  TeamOptKqm,
  TeamOptLockedMains,
  TeamOptLockedWeapon,
  TeamOptOpeningEnergy,
  TeamRotation,
  TeamRotationScope,
}
export {
  allArtifactSetExclusionKeys,
  applyTeamRotation,
  artSetRuleKeys,
  blastShieldKeys,
  cachedArtifact,
  defaultInitialWeapon,
  defaultInitialWeaponKey,
  defaultTeamOptKqm,
  defLoadoutExportSetting,
  forcedSet,
  handleArtSetExclusion,
  initCharTC,
  initCustomMultiTarget,
  initCustomTarget,
  initialPandoTeam,
  initialWeapon,
  initTeamOpt,
  initTeamOptAttack,
  innateAuraKeys,
  isInnateAura,
  isPandoTeamCharacterKey,
  isSetRule,
  keepCustomEnemy,
  keepOnField,
  MAX_DESC_LENGTH,
  MAX_ENEMY_HP,
  MAX_NAME_LENGTH,
  maxBuildsToShowList,
  newPandoStatFilterTag,
  onFieldByHand,
  pandoCritModeKeys,
  pandoMaxBuildsToShowDefault,
  pandoMaxBuildsToShowList,
  pandoMembers,
  pandoStatFilterStatKeys,
  pandoStatFilterStatQtKeys,
  pandoTeammateMembers,
  pandoTeamSrcKeys,
  parseTeamRotation,
  restoreCustomEnemy,
  TEAM_OPT_MAX_ATTACKS,
  TEAM_ROTATION_TYPE,
  teamOptEnergyRotationFields,
  teamRotationExport,
  teamRotationScope,
  teamRotationTargets,
  toBuildTc,
  validateArtifact,
  validateCustomMultiTarget,
  validateEnemyOverride,
  validateFightSettings,
  validateTeamEnemy,
  validateTeamOpt,
  withForcedSet,
}
