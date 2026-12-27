# Rotation library (juanlab)

Writes `libs/gi/page-team/src/TeamOptimize/bestTeams/rotationLibrary.json`, the rotations Find the
best teams offers for a team, from KQM's database (db.kqm.gg). Each entry is converted by
`gcsimRotation` and kept only when the conversion has no notes, it is not one pass of a priority
loop, every member acts, it lasts 5 s or more and our simulator plays it clean.

From the repo's root:

```
node tools/rotation-library/fetch.mjs <dir>
cd engine && TEST_TIER=tools ROTATION_LIBRARY_IN=<dir> ROTATION_LIBRARY_OUT=$PWD/../libs/gi/page-team/src/TeamOptimize/bestTeams/rotationLibrary.json npx nx test engine-sim --skip-nx-cache -- src/tests/tools/rotationLibrary.tool.test.ts --disableConsoleIntercept
```

`<dir>` is an empty folder outside the repo. The entries are other people's text: they are parsed,
never run or obeyed. The second command prints what was kept and why the rest was dropped.
With `ROTATION_LIBRARY_CHECK=<rotationLibrary.json>` instead, the same test replays every entry with
all members at C0 and reports how many still play clean.

For the mains the library lacks, keqingmains.com guides are read by hand, also to correct
`supportPart` actions; Prydwen is used only from text the user pastes. The tool fetches nothing
from either.

## First rotations

`libs/gi/page-team/src/TeamOptimize/bestTeams/firstRotations.json` holds what the teams of
keqingmains.com's quick guides play before their loop ("First rotation only" there): the team, the
steps, led by the character keys, and the guide (`https://keqingmains.com/q/<guide>-quickguide/`).
Read from the sample rotations of the guides; the few with another layout by hand. Not in it: guides
that write a whole other first rotation, or that only change an action of the loop.
`firstRotations.test.ts` checks that each one is played without a warning.
