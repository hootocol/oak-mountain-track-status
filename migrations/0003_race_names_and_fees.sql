-- A race's event name ("Gold Cup"; empty for a regular local race) and its
-- entry fee in whole dollars (0 is free; empty when not set). The API checks
-- both.
ALTER TABLE race ADD COLUMN name TEXT;
ALTER TABLE race ADD COLUMN fee INTEGER CHECK (fee >= 0);
