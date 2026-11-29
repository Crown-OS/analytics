CREATE TABLE salts (
  day TEXT PRIMARY KEY,
  salt TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL,
  name TEXT NOT NULL,
  pathname TEXT NOT NULL,
  hostname TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  session_id INTEGER NOT NULL,
  props TEXT,
  sd INTEGER,
  et INTEGER NOT NULL DEFAULT 0,
  eng_ts INTEGER,
  source TEXT NOT NULL DEFAULT '',
  referrer TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT '',
  utm_medium TEXT NOT NULL DEFAULT '',
  utm_source TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  utm_content TEXT NOT NULL DEFAULT '',
  utm_term TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  country_name TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  region_name TEXT NOT NULL DEFAULT '',
  city INTEGER NOT NULL DEFAULT 0,
  city_name TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '',
  browser TEXT NOT NULL DEFAULT '',
  browser_version TEXT NOT NULL DEFAULT '',
  os TEXT NOT NULL DEFAULT '',
  os_version TEXT NOT NULL DEFAULT ''
);

CREATE INDEX events_ts ON events (ts);

CREATE TABLE sessions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  start INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  entry_page TEXT NOT NULL DEFAULT '',
  entry_page_hostname TEXT NOT NULL DEFAULT '',
  exit_page TEXT NOT NULL DEFAULT '',
  exit_page_hostname TEXT NOT NULL DEFAULT '',
  pageviews INTEGER NOT NULL DEFAULT 0,
  events INTEGER NOT NULL DEFAULT 0,
  duration INTEGER NOT NULL DEFAULT 0,
  is_bounce INTEGER NOT NULL DEFAULT 1,
  entry_props TEXT,
  last_pageview_id INTEGER,
  source TEXT NOT NULL DEFAULT '',
  referrer TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT '',
  utm_medium TEXT NOT NULL DEFAULT '',
  utm_source TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  utm_content TEXT NOT NULL DEFAULT '',
  utm_term TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  country_name TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  region_name TEXT NOT NULL DEFAULT '',
  city INTEGER NOT NULL DEFAULT 0,
  city_name TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '',
  browser TEXT NOT NULL DEFAULT '',
  browser_version TEXT NOT NULL DEFAULT '',
  os TEXT NOT NULL DEFAULT '',
  os_version TEXT NOT NULL DEFAULT ''
);

CREATE INDEX sessions_start ON sessions (start);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE goals (
  id INTEGER PRIMARY KEY,
  event_name TEXT,
  page_path TEXT,
  scroll_threshold INTEGER NOT NULL DEFAULT -1,
  display_name TEXT NOT NULL UNIQUE,
  custom_props TEXT,
  inserted_at INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK ((event_name IS NULL) != (page_path IS NULL))
);

INSERT INTO goals (event_name, display_name) VALUES
  ('Download ISO', 'Download ISO'),
  ('Outbound Link: Click', 'Outbound Link: Click'),
  ('File Download', 'File Download'),
  ('404', '404');

CREATE TABLE allowed_props (
  name TEXT PRIMARY KEY
) WITHOUT ROWID;

INSERT INTO allowed_props (name) VALUES ('placement'), ('version'), ('url'), ('path');

CREATE TABLE segments (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('personal', 'site')),
  segment_data TEXT NOT NULL,
  owner_email TEXT,
  inserted_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE annotations (
  id INTEGER PRIMARY KEY,
  note TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('personal', 'site')),
  datetime INTEGER NOT NULL,
  granularity TEXT NOT NULL CHECK (granularity IN ('date', 'minute')),
  owner_email TEXT,
  inserted_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX annotations_datetime ON annotations (datetime);
