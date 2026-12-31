-- One row per server and day. There is no address, name or location in here.
CREATE TABLE IF NOT EXISTS days (
  id TEXT NOT NULL,
  day TEXT NOT NULL,
  version TEXT NOT NULL,
  minutes INTEGER NOT NULL,
  PRIMARY KEY (id, day)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS days_by_day ON days (day);
