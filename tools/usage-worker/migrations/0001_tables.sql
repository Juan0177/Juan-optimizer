-- A visit as its page told it last, and nothing that says whose it is. JSON columns: `firsts` and
-- `steps` lists of names, `pages` {name: [times, seconds]}, `uses` {name: times}, `runs` {name:
-- {started, done, stopped, failed: {why: times}, seconds: [...]}}, as in libs/gi/usage/src/post.ts.
CREATE TABLE visit (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  site TEXT NOT NULL,
  n INTEGER NOT NULL,
  version TEXT NOT NULL,
  build TEXT NOT NULL,
  country TEXT NOT NULL,
  lang TEXT NOT NULL,
  shown TEXT NOT NULL,
  translated INTEGER NOT NULL,
  device TEXT NOT NULL,
  browser TEXT NOT NULL,
  os TEXT NOT NULL,
  source TEXT NOT NULL,
  had_data INTEGER,
  firsts TEXT NOT NULL,
  steps TEXT NOT NULL,
  seconds INTEGER NOT NULL,
  pages TEXT NOT NULL,
  uses TEXT NOT NULL,
  runs TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX visit_day ON visit (day);

-- An error of one build, and each visit it came in
CREATE TABLE problem (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL,
  build TEXT NOT NULL,
  message TEXT NOT NULL,
  stack TEXT NOT NULL,
  components TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE problem_visit (
  problem TEXT NOT NULL,
  visit TEXT NOT NULL,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  times INTEGER NOT NULL,
  page TEXT NOT NULL,
  running TEXT NOT NULL,
  trail TEXT NOT NULL,
  heap INTEGER,
  memory REAL,
  cores INTEGER,
  PRIMARY KEY (problem, visit)
) WITHOUT ROWID;
CREATE INDEX problem_visit_day ON problem_visit (day);

-- Each day's totals, kept for good: in how many visits, how often, and the seconds of it
CREATE TABLE daily (
  day TEXT NOT NULL,
  site TEXT NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  visits INTEGER NOT NULL,
  times INTEGER NOT NULL,
  seconds INTEGER NOT NULL,
  PRIMARY KEY (day, site, kind, name)
) WITHOUT ROWID;
