# formulas

The formula half of every character, weapon and artifact-set sheet, plus elemental reactions and
elemental resonance: the calculation-node graphs (`Data`) the optimizers evaluate. No UI. The
site's `libs/gi/sheets` holds the display half (talent and set-effect documents) and reads these
modules.

## Layout

| Path | Holds |
| --- | --- |
| `characters/<SheetKey>.ts` | One module per character sheet |
| `characters/traveler/` | One function per element; `index.ts` builds the 14 Traveler sheets |
| `weapons/<Type>/<Key>.ts`, `artifacts/<Key>.ts` | One module per weapon and per set |
| `reaction.ts`, `resonance.ts` | Reaction and resonance team buffs |
| `sheetUtil.ts`, `*/dataUtil.ts` | Node builders the modules share |
| `registry.ts` | Data by key (`characterData`, `weaponData`, `artifactData`), `allArtifactData`, `weaponDisplayData` |
| `charData.ts` | A character's data list for a team calculation |
| `names.ts` | `TransName` descriptors for node names |
| `conditionals.ts`, `conditionals.gen.json` | The conditional catalog |

## Rules

- A module exports `data` and every node or value its display half reads. The display half
  destructures them from the registry: `const { data, dmgFormulas } = characterFormulas.Bennett`.
- Names are data. `charNames(key)`, `st`, `stg` and `trans` from `names.ts` return a `TransName`
  (`{ ns, key18, values }`), which the site renders (`resolveInfo` in `gi/ui`). A `TransName` goes
  only in the `name` or `textSuffix` of an `infoMut`.
- The display half may add display info to a node (`variant`, `multi`, `unit`, `isTeamBuff`, the
  `path` of a shown node). The engine never reads node info for numbers, so a worker that loads
  only these modules computes the same values as the page.
- Registry order is load order: `allArtifactData` and `weaponDisplayData` merge in registry
  order, which matches the site's registries.

## Adding a character, weapon or set

1. Add the formula module here, exporting `data`.
2. Add it to its registry (`characters/index.ts`, `weapons/<Type>/index.ts` or
   `artifacts/index.ts`) at the same place as in the site's registry.
3. Add the display half in the site (`libs/gi/sheets/src/...`), reading the module from
   `characterFormulas`, `weaponFormulas` or `artifactFormulas`.
4. Regenerate the conditional catalog from the site: in `libs/gi/sheets`, run
   `UPDATE_CATALOG=1 npx vitest run src/conditionalCatalog.test.ts`, then
   `npx biome format --write` the JSON from the engine root. That test fails while the catalog
   is out of date.

## Conditional catalog

`conditionals.gen.json` lists, per artifact set, its set counts and each count's conditional
documents, and per weapon its conditional documents: each one's `path`, label key (`name`, the
i18n key of its label) and state keys, as the site's sheets declare them. Team code picks
conditional states from it (`team/itemConditionals`, `optimizers/team/setRules`).

## Open questions inherited from the sheets

Notes the sheets carried as TODO comments, kept here until someone checks them against the game:

- `artifacts/BlizzardStrayer.ts`: this crit rate is on-hit. Might put it in a `hit.critRate_` namespace later.
- `artifacts/DisenchantmentInDeepShadow.ts`: this crit rate is on-hit. Might put it in a `hit.critRate_` namespace later.
- `characters/Alhaitham.ts`: is this total or premod; test with nahida
- `characters/Cyno.ts`: Check if this is total or premod If it is total, this fits with Shenhe, where dmgInc is allowed to inherit from total If it is premod, this breaks Shenhe's "precedent"
- `characters/Cyno.ts`: Technically this only applies to certain hits
- `characters/Layla.ts`: Check if this produces the correct output. Maybe we need to multiply the MV by 120%?
- `characters/Linnea.ts`: adjust this, either here or in reaction.ts
- `characters/Lynette.ts`: Check if this is overridable
- `characters/Lyney.ts`: Check if this scales with Bennett ult. If it does not, change this to premod.atk
- `characters/Mavuika.ts`: Surely this will be fixed
- `characters/Navia.ts`: Verify this
- `characters/Neuvillette.ts`: Is this really special multiplier?
- `characters/Ororon.ts`: Double check this
- `characters/SangonomiyaKokomi.ts`: below should be for `total`
- `characters/ShikanoinHeizou.ts`: After non-stacking buffs const staminaSprintDec_ = percent(dm.passive3.staminaSprintDec_)
- `characters/ShikanoinHeizou.ts`: after non-stacking buffs staminaSprintDec_
- `characters/Sigewinne.ts`: Updaet once DM is fixed
- `characters/Zhongli.ts`: below should be for `total`
- `characters/traveler/pyro.ts`: (no detail in the original note)
- `resonance.ts`: this crit rate is on-hit. Might put it in a `hit.critRate_` namespace later.
- `weapons/Catalyst/EverlastingMoonglow.ts`: technically should be in "total", but should be fine as premod
- `weapons/Catalyst/JadefallsSplendor.ts`: verify this... there is no way to atm. Pretty sure this is premod, but lets leave it as total because it is prettier formatted
- `weapons/Claymore/RedhornStonethresher.ts`: technically should be in "total", but should be fine as premod
- `weapons/Claymore/RedhornStonethresher.ts`: technically should be in "total", but should be fine as premod
- `weapons/Claymore/UltimateOverlordsMegaMagicSword.ts`: Verify this number
- `weapons/Sword/CinnabarSpindle.ts`: should be total
- `weapons/Sword/LightOfFoliarIncision.ts`: Check if this is total or premod. Probably will be total since it is dmgInc
