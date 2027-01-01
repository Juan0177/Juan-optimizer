-- The most memory the browser gives a page (MB): a 32-bit browser's is about half of others'
ALTER TABLE problem_visit ADD COLUMN heap_limit INTEGER;
