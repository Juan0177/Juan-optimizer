# Published teams audit (2026-12-23)

All 133 characters were played beside gcsim (`e86d15d`) and kqmsim (`ee4aa27ed`), alone (each action
into every other, C0 and C6, long strings) and in 476 configs of KQM's public database (116
characters). Where the two disagree, in this order: the game's text, the game files (hit pauses,
element gauges, ICDs, heavy hits, durations, cooldowns), the frame counters' count sheets (hit and
cancel frames), then the simulators' code.

328 configs can be compared as they are (the standard enemy, no second pass, no real Energy, no
hits on the player): the team's damage is within 2.8% of kqmsim's on average, half of them within
1.5%. Before the audit it was 4.1% and 2.3%.

## Reference defects

| Character or item | Reference | The app |
| --- | --- | --- |
| Anemo Traveler | Gust Surge has Venti's multipliers | its own (27 to 45% less) |
| Collei | the Burst's extensions are never counted anew: shorter from the second cast on | each cast its own |
| Venti | a tap Skill always CRITs | its CRIT Rate |
| Razor, Cyno, Escoffier, Ineffa, Arlecchino, Clorinde | hit pauses in seconds taken as frames | the game files' |
| Aino | the Skill's pause is on an unused copy of the hit | paused |
| Nilou N2, Lisa N3 | dash and jump cancels swapped | the count sheet's |
| Lyney, Kazuha, Ayato, Hu Tao, Rosaria, Mizuki, Jahoda, Sethos, Lauma, Amber, Vodyanitsa | a few frames unlike their own count sheets | the count sheet's |
| Linnea | placeholder frames; Lumi's Standard Power Form as fast as the Super one; the Million Ton Crush only with a fifth press | the count sheet's; "E E E E" and "5[E]" both reach it, 107 frames after the first press |
| Mualani | Wave Momentum every 44 frames | 43 (counted: 42 or 43) |
| Zibai | the N2's walk cancel | the count sheet's |
| Ocean-Hued Clam | heals between two foams go to the next one | lost, as in the game |

## Accepted differences

- **Real Energy.** kqmsim plays `if .burst.ready` only with the Energy for it; the comparison plays
  a `Q?` whenever its cooldown allows. Lyney with Kazuha, Chasca and about 30 more configs.
- **Riptide.** Slash's and Flash's cooldowns run on the enemy, whose pauses stretch them; Flash's
  three hits are 0.3 s apart and Blast comes 0.8 s after the Burst (game files).
- **Mavuika.** Rings of Searing Radiance every 120 frames; a plain dash between two Charged Attacks
  of the Flamestrider cancels it, as `dash[charge_cancel=1]`.
- **Shards.** Crystallize shards are picked up unless the rotation has shard pickups of its own: a
  config without `pick_up_crystallize` has less from Archaic Petra.
- **Expected values.** Chances (A1 of Klee, C6 of Yoimiya, C2 of Mona and Chevreuse, passives of
  Emilie, Dehya's CRITs) are accumulated, not rolled.
- **Travelers** play Lumine's frames. **Kachina and Nefer** are in neither simulator: their frames
  are estimates.
- **Not compared:** `hurt` configs, two passes over a rotation, `swap_delay`, enemies of another
  size (82 configs), members released after the public simulators.

## Known limits

Hits on the player, a Dendro Core's damage to the active member, gear effects on their wearer's
clock (they run on world time), high plunges of kits without `plungeHeights`, Jean's Swirl on
herself, long Skill holds of Sayu and Kirara on import, `delay(n)` read as `wait(n)`, ATK SPD gained
in the middle of a string, particles of Favonius weapons for effects that count particles, and
Charged Attacks gcsim has no code for (Xinyan's).
