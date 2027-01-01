/** What is known of single characters besides their numbers: for their own pages */
import { fmtInt, pct } from './shell.mts'

/** What the optimizer models for characters whose talent names are not out yet */
export const KIT_NOTES: Record<string, string[]> = {
  Danica: [
    'Storm Anchor: Electro RES shred, with extra Electro and Cryo shred in Radiance',
    "Attendant Form: Maid: Royal Guard (party ATK from Danica's ATK) or Maid: Cleaner (Will to Purge damage bonus)",
    'Elemental Burst cast in Radiance: Stellar-Conduct, and the A4 ATK SPD stacks',
    'Stellar-Conduct hits, C2 "Let Us Toast" stacks and the C6 Elevated Stellar-Conduct damage',
  ],
  Anastasya: [
    'Blessing of Love or Honor, and To the New World',
    'Radiance: Stellar-Conduct or Stellar Swirl, including Stellar Swirl vortices',
    'Accolades for the whole party, with or without Sealing',
    'Stellar hits from the skill, burst and Honor Normal Attacks',
  ],
  Valeriy: [
    'Offensive Directive: flat Electro or Stellar-Conduct damage for the active character',
    'Impact Momentum spent by the special Charged Attack (A4), up to 130 at C4',
    'Radiance: Stellar-Conduct, the C2 party Elemental Mastery and the C6 CRIT buffs',
  ],
  Mitya: [
    'Detection Core states (Steady or Overloaded) and Gradient Beacons for the A1 Elemental Mastery',
    'Stellar-Conduct hits from beacons and core detonations',
  ],
}
/** A character's `allStat_gen.json` skillParam entry: talent → parameter → values per level */
export type SkillParams = Record<string, number[][]>
/**
 * Characters also played as supports: what they give the party, from their kit data (talent level 9
 * where it scales). Shown first on their page; the computed rankings there are for their DPS build.
 * The role weight comes from the user: Danica is mainly a support, Mitya and the Tsaritsa are
 * played as supports and DPS about equally.
 */
export const SUPPORT_NOTES: Record<string, (sp: SkillParams) => string> = {
  Danica: (sp) => {
    // burst parameters in the order of libs/gi/sheets/src/Characters/Danica:
    // [5] party ATK as a share of her ATK, [6] its cap, [10] Energy cost
    const share = sp.burst[5][8]
    const cap = sp.burst[6][8]
    const energy = sp.burst[10][0]
    const [[perHundredAtk], [maxBase]] = sp.passive3
    const [[shred], [radShred], [radCryoShred]] = sp.passive1
    const p = (x: number) => pct(x * 100)
    return `<section class="panel support">
<h2>Danica as a support</h2>
<p>Danica is mainly played as a support, in Maid: Royal Guard form. What she gives the party, at talent level 9:</p>
<ul>
<li><strong>Party ATK<i>:</i></strong> <span>after her Elemental Burst in Radiance: Stellar-Conduct, Maid: Royal Guard gives every party member ATK equal to ${p(share)} of Danica's own ATK, up to ${fmtInt(cap)}. That cap needs about ${fmtInt(Math.round(cap / share / 100) * 100)} ATK, so in practice every point of her ATK counts.</span></li>
<li><strong>Stellar-Conduct<i>:</i></strong> <span>every 100 ATK she has raises the party's Base Stellar-Conduct DMG by ${p(perHundredAtk)}, up to ${p(maxBase)} at ${fmtInt(Math.round((maxBase / perHundredAtk) * 100))} ATK.</span></li>
<li><strong>RES shred<i>:</i></strong> <span>her Storm Anchor lowers enemies' Electro RES by ${p(shred)}, and in Radiance by another ${p(radShred)} plus ${p(radCryoShred)} Cryo RES, whatever her stats.</span></li>
</ul>
<p>So a support Danica wants ATK: ATK% main stats (or an Energy Recharge sands if she needs one), ATK% substats and a weapon with high base ATK, plus enough Energy Recharge for her ${energy}-Energy burst. In the app, turn on Maid: Royal Guard and the burst enhancement to see the exact ATK she gives each teammate.</p>
<p class="note">The rankings below are for her on-field DPS build (Maid: Cleaner).</p>
</section>`
  },
  Mitya: (sp) => {
    // libs/gi/sheets/src/Characters/Mitya: burst [2] beacons created, [4] Energy cost
    const beacons = sp.burst[2][0]
    const energy = sp.burst[4][0]
    const [[emPerBeacon]] = sp.passive1
    const [[perEm], [maxBase]] = sp.passive3
    const p = (x: number) => pct(x * 100)
    return `<section class="panel support">
<h2>Mitya as a support</h2>
<p>Mitya is played both as a support and as a DPS, about equally. What he gives the party:</p>
<ul>
<li><strong>Elemental Mastery<i>:</i></strong> <span>with a Steady State Detection Core, every party member gains ${emPerBeacon} Elemental Mastery for each Gradient Beacon Mitya has. His Elemental Burst creates ${beacons} beacons.</span></li>
<li><strong>Stellar-Conduct<i>:</i></strong> <span>every point of Elemental Mastery he has raises the party's Base Stellar-Conduct DMG by ${Number((perEm * 100).toPrecision(3))}%, up to ${p(maxBase)} at ${fmtInt(Math.round(maxBase / perEm))} Elemental Mastery.</span></li>
</ul>
<p>So a support Mitya wants Elemental Mastery, about ${fmtInt(Math.round(maxBase / perEm))} for the full Stellar-Conduct bonus, plus enough Energy Recharge for his ${energy}-Energy burst.</p>
<p class="note">The rankings below are for his DPS build (Overloaded Detection Core).</p>
</section>`
  },
  Anastasya: (sp) => {
    // libs/gi/sheets/src/Characters/Anastasya: burst [1] Love's Stellar Glimmer DMG bonus, last: Energy cost
    const loveBonus = sp.burst[1][8]
    const energy = sp.burst[sp.burst.length - 1][0]
    const [[critDmg], [accoladesDuration]] = sp.passive1
    const [, [swirlMult]] = sp.passive2
    const [, [perHundredAtk], [maxBase]] = sp.passive3
    const p = (x: number) => pct(x * 100)
    const capAtk = fmtInt(Math.round((maxBase / perHundredAtk) * 100))
    return `<section class="panel support">
<h2>The Tsaritsa as a support</h2>
<p>The Tsaritsa is played both as a support and as a DPS, about equally, in Stellar-Conduct and Stellar Swirl teams. What she gives the party, at talent level 9:</p>
<ul>
<li><strong>CRIT DMG<i>:</i></strong> <span>her Elemental Skill gives every party member Accolades for ${accoladesDuration}s: +${p(critDmg)} CRIT DMG.</span></li>
<li><strong>Stellar Glimmer DMG<i>:</i></strong> <span>with the Blessing of Love, her Elemental Burst To the New World increases nearby party members' Stellar Glimmer reaction DMG (Stellar-Conduct and Stellar Swirl) by ${p(loveBonus)}.</span></li>
<li><strong>Base DMG<i>:</i></strong> <span>every 100 ATK she has raises the party's Base Stellar-Conduct and Stellar Swirl DMG by ${p(perHundredAtk)}, up to ${p(maxBase)} at ${capAtk} ATK.</span></li>
<li><strong>Stellar Swirl<i>:</i></strong> <span>while she is in the party, Stellar Swirl's base reaction multiplier is ${p(swirlMult)} higher.</span></li>
</ul>
<p>So a support Tsaritsa wants ATK, about ${capAtk} for the full base DMG bonus, plus enough Energy Recharge for her ${energy}-Energy burst.</p>
<p class="note">The rankings below are for her DPS build (Blessing of Honor), in both team types.</p>
</section>`
  },
}
