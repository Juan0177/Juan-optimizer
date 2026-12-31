-- The errors of a visit: without it, a query that asks for them reads the whole table for each visit
CREATE INDEX problem_visit_visit ON problem_visit (visit);
-- (how few they are: else the nightly totals would go through all visits to find them)
ANALYZE problem_visit;
