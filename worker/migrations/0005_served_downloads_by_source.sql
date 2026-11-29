CREATE TABLE served_downloads (
  date TEXT NOT NULL,
  source TEXT NOT NULL,
  country TEXT NOT NULL,
  os TEXT NOT NULL,
  served INTEGER NOT NULL,
  PRIMARY KEY (date, source, country, os)
) WITHOUT ROWID;

INSERT INTO served_downloads (date, source, country, os, served)
SELECT date, 'SourceForge', country, os, served FROM sourceforge_downloads;

DROP TABLE sourceforge_downloads;
