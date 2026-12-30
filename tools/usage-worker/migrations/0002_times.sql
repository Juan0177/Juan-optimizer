-- When a visit was first and last heard from, in minutes since 1970; empty for visits before this
ALTER TABLE visit ADD COLUMN began INTEGER;
ALTER TABLE visit ADD COLUMN seen INTEGER;
