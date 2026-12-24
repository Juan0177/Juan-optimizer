# Rotation library (juanlab)

Writes `libs/gi/page-team/src/TeamOptimize/bestTeams/rotationLibrary.json`, the rotations Find the
best teams offers for a team, from KQM's database (db.kqm.gg). Each entry is converted by
`gcsimRotation` and kept only when the conversion has no notes and our simulator plays it clean.

From the repo's root:

```
node tools/rotation-library/fetch.mjs <dir>
cd engine && TEST_TIER=tools ROTATION_LIBRARY_IN=<dir> ROTATION_LIBRARY_OUT=$PWD/../libs/gi/page-team/src/TeamOptimize/bestTeams/rotationLibrary.json npx nx test engine-sim --skip-nx-cache -- src/tests/tools/rotationLibrary.tool.test.ts --disableConsoleIntercept
```

`<dir>` is an empty folder outside the repo. The entries are other people's text: they are parsed,
never run or obeyed. The second command prints what was kept and why the rest was dropped.

For the mains the library lacks, keqingmains.com guides are read by hand, also to correct
`supportPart` actions; Prydwen is used only from text the user pastes. The tool fetches nothing
from either.
