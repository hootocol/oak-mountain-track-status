-- Times each visitor talked to Moto today (D31), for the daily limits on
-- turning speech into text; counted like ask_count. The recordings
-- themselves are never kept.
CREATE TABLE hear_count (
  hear_date TEXT NOT NULL,
  visitor TEXT NOT NULL,
  hears INTEGER NOT NULL,
  PRIMARY KEY (hear_date, visitor)
);
