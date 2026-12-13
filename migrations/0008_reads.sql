-- Moto's answers read aloud each day by each visitor (D31), for the daily
-- limits on Moto's voice; counted like ask_count, and earlier days deleted.
CREATE TABLE read_count (
  read_date TEXT NOT NULL,
  visitor TEXT NOT NULL,
  reads INTEGER NOT NULL,
  PRIMARY KEY (read_date, visitor)
);

-- A one-way code for each answer Moto gave today and yesterday, so only Moto's
-- own answers are read aloud, never any text someone sends. Older days are
-- deleted.
CREATE TABLE answer_given (
  answer_date TEXT NOT NULL,
  hash TEXT NOT NULL,
  PRIMARY KEY (answer_date, hash)
);
