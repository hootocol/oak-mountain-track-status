-- Rider points (D44): USA BMX's public standings, this season and past ones,
-- a row a page of a list. list is kind|area|group (district|AL01|Boys);
-- riders is the page's riders as JSON, each [profile, first, last, place,
-- points, class, from]. crawl is the read that last saw the page: once a
-- read is through, pages of its seasons it didn't see are deleted. Only what
-- USA BMX shows publicly is kept; searches aren't.
CREATE TABLE points_page (
  season TEXT NOT NULL,
  list TEXT NOT NULL,
  page INTEGER NOT NULL,
  crawl INTEGER NOT NULL,
  kind TEXT NOT NULL,
  area TEXT NOT NULL,
  grp TEXT NOT NULL,
  riders TEXT NOT NULL,
  PRIMARY KEY (season, list, page)
);
-- Where the read is: its lists (JSON, each with its season, from USA BMX's
-- reference list when the read starts), the list and page next, the times
-- that page has failed, the seasons with a list given up on this read
-- (JSON), the day the read
-- started and the last day a read was read through (the read is part way
-- while they differ; a read through sets both), and the seasons kept then,
-- newest first (JSON).
CREATE TABLE points_read (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  read_on TEXT NOT NULL,
  crawl INTEGER NOT NULL,
  lists TEXT NOT NULL,
  list_index INTEGER NOT NULL,
  page INTEGER NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  gave_up TEXT NOT NULL DEFAULT '[]',
  done_on TEXT,
  seasons TEXT NOT NULL DEFAULT '[]'
);
-- A past season read through after it ended: its standings are final, so
-- it isn't read again.
CREATE TABLE points_season (
  season TEXT PRIMARY KEY,
  final_on TEXT NOT NULL
);
-- Rider points searches each visitor made each day, for the daily limits;
-- counted like ask_count, and earlier days deleted. What was searched for
-- isn't kept.
CREATE TABLE search_count (
  search_date TEXT NOT NULL,
  visitor TEXT NOT NULL,
  searches INTEGER NOT NULL,
  PRIMARY KEY (search_date, visitor)
);
