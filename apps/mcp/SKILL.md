---
name: stellar-optimizer
description: Calculates Genshin Impact damage with the Stellar Optimizer engine instead of guessing. Use it whenever someone asks for a Genshin Impact team's DPS, compares characters, teams, weapons, artifact sets, main stats, constellations or rotations, asks how much Energy Recharge someone needs, wants a better rotation or builds from their own artifacts (GOOD file or UID), has a gcsim config, or asks what a talent, constellation, weapon or artifact set does.
license: AGPL-3.0-or-later
compatibility: Needs Node.js 18 or newer. Works without internet access; only reading a UID or a link to a sim, and the art in pictures, need it.
---

# Stellar Optimizer

Genshin Impact numbers from memory are usually wrong: kits, weapons and multipliers change with
every version, and a team's DPS depends on its rotation, buffs and Energy. This skill has a
simulator that plays the rotation hit by hit with the game's own data. Always run it for a number,
and name what it assumed.

If tools named `simulate_team`, `rank_builds` and so on are already available, use those: they are
the same engine. Otherwise run the script beside this file:

```sh
node ${CLAUDE_SKILL_DIR}/scripts/main.mjs simulate_team '{"members": [{"character": "Raiden"}, {"character": "Xingqiu"}, {"character": "Bennett"}, {"character": "Xiangling"}]}'
```

`${CLAUDE_SKILL_DIR}` is this skill's folder. Where it is not filled in, use the folder's path. If the
script is not there, `npx -y stellar-optimizer` in place of `node …/main.mjs` does the same.

It prints the answer as text; `--json` prints all of it. A calculation takes about 10 to 40 seconds, a
rotation search about a minute, or longer where you give it more `"seconds"`. Give it up to 5 minutes.

## Which tool

| They want | Tool |
|---|---|
| A team's DPS, or two teams, weapons or constellations compared | `simulate_team`, once per variant with one thing changed |
| The best weapon, artifact set or main stats for someone | `rank_builds` with `"rankFor"` |
| What to pull next: a constellation or a weapon | `rank_upgrades`, for the team with the constellations and weapons they have |
| Who else could be in a team, or the team at other constellations or with signature weapons | `compare_teammates` with `"candidates"`, `"constellations"` or `"signatures"`; tell them it takes a minute or two |
| Which stat, talent or level to raise | `stat_sensitivity` |
| What an attack hits for, or what the DPS is if it hits less often, reacts or always crits | `list_attacks` |
| A team as a gcsim config, or a gcsim config or link played here | `export_gcsim`, `import_gcsim` |
| Only how much Energy Recharge someone needs | `energy_recharge`, with the team where they named one; it takes about a second |
| Whether a Burst is worth its Energy Recharge, or how often to use it | `compare_bursts`; tell them it takes up to a minute |
| A better rotation for a team | `search_rotations` |
| A picture of a team to post | the tool that calculated it, with `--picture <folder>` |
| Teams or a rotation for a character | `find_teams` |
| What a talent, constellation, weapon or set does | `get_game_data`; to find its name, `search_game_data` |
| Builds from their own artifacts | `optimize_artifacts` with `--inventory <file or UID>` |
| Their saved teams | `list_teams` with `--inventory <database file>` |
| How to write a rotation, or what the numbers mean | `get_guide` |

`node …/main.mjs help <tool>` prints a tool's input. Before writing a rotation yourself, run
`get_guide '{"topic": "rotation", "characters": ["Raiden", "…"]}'`: it has the notation and what is
special about each character.

## Good answers

- Only names are needed. Missing builds are filled in with KQM-standard ones and a missing rotation
  with a known or generated one. Pass on what they did tell you: constellations, weapons, stats.
- Say what was assumed, in a sentence: constellations, weapons, enemy, and where the rotation is from.
- To compare, change one thing at a time and keep the rest of the returned `team` as it is. A
  difference under about 2% is a tie.
- A member whose Energy Recharge is below what the rotation needs would miss Bursts in the game. Say so.
- Compare numbers from this tool with each other, not with those of other calculators or videos:
  their rotations, enemies and builds differ.
- For Stygian Onslaught give `"fight": {"mode": "stygian"}`, or its boss in `"enemy"`: Bursts start empty
  and no Energy comes from enemies, so the best rotation and builds are other ones.
- `"fight": {"playerSkill": "normal"}` (or `"casual"`) plays and searches rotations as most people press them;
  the default is a pro who presses everything as early as it can be.
- `"fill"` says how builds they left out are chosen: `{"artifacts": "casual"}` for an average player's,
  `{"limitedWeapons": true}`, `{"leaveOut": ["Emblem"]}`.
- With `--inventory`, ask for the file or UID. Do not look for one on their computer.
- The answer's `link` opens the team in Stellar Optimizer (https://stellaroptimizer.com), where they
  can go on by hand. Copy it exactly, as a link, when they want to see or keep the team.
