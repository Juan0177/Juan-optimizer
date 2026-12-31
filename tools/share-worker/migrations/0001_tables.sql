-- A shared team. `data` is a team link's data (libs/gi/ui/src/util/teamLink.ts), `hash` its SHA-256
-- (`id` is made from it: the same team has the same link). `made` and `opened` are days since 1970.
CREATE TABLE team (
  id TEXT PRIMARY KEY,
  hash TEXT NOT NULL,
  site TEXT NOT NULL,
  name TEXT NOT NULL,
  members TEXT NOT NULL,
  dps REAL,
  made INTEGER NOT NULL,
  opened INTEGER NOT NULL,
  data TEXT NOT NULL
);

-- How much was added on a day: what keeps one day from filling the database
CREATE TABLE day (
  day INTEGER PRIMARY KEY,
  size INTEGER NOT NULL
);
