CREATE TABLE sourceforge_days (
  date TEXT PRIMARY KEY,
  total INTEGER NOT NULL,
  synced_at TEXT NOT NULL
);

CREATE TABLE sourceforge_downloads (
  date TEXT NOT NULL,
  country TEXT NOT NULL,
  os TEXT NOT NULL,
  served INTEGER NOT NULL,
  PRIMARY KEY (date, country, os)
) WITHOUT ROWID;
