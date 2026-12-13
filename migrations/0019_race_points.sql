-- A race's points (user, 2026-12-13): 1 single, 2 double, 3 triple. A race
-- the older site schedules gets single, like a local race. The operator set
-- the 2027 races already scheduled: all single but the Gold Cup qualifier
-- (triple) and the State Qualifier (double).
ALTER TABLE race ADD COLUMN points INTEGER NOT NULL DEFAULT 1
  CHECK (points IN (1, 2, 3));
UPDATE race SET points = 3 WHERE race_date = '2027-05-22' AND name = 'Gold Cup';
UPDATE race SET points = 2 WHERE race_date = '2027-05-23' AND name = 'State Qualifier';
