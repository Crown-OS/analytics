import { VISIT_COLUMNS, type VisitAttributes } from "./visit-attributes";

const SESSION_IDLE_SECONDS = 30 * 60 + 59;

export type StoredEvent = {
  timestamp: number;
  name: string;
  pathname: string;
  hostname: string;
  props: Record<string, string>;
  interactive: boolean;
  scrollDepth: number;
  engagementTime: number;
  userId: number;
  previousUserId: number | null;
  visit: VisitAttributes;
};

class Params {
  readonly values: unknown[] = [];
  private readonly slots = new Map<string, number>();

  ref(key: string, value: unknown) {
    let slot = this.slots.get(key);
    if (slot === undefined) {
      this.values.push(value);
      slot = this.values.length;
      this.slots.set(key, slot);
    }
    return `?${slot}`;
  }
}

const propsJson = (props: Record<string, string>) =>
  Object.keys(props).length > 0 ? JSON.stringify(props) : null;

function activeSessionCte(p: Params, event: StoredEvent) {
  const current = p.ref("uid", event.userId);
  const previous = p.ref("prev_uid", event.previousUserId ?? event.userId);
  const cutoff = p.ref("cutoff", event.timestamp - SESSION_IDLE_SECONDS);
  return `WITH a AS (
    SELECT s.* FROM sessions s LEFT JOIN events lp ON lp.id = s.last_pageview_id
    WHERE s.user_id IN (${current}, ${previous}) AND max(s.ts, coalesce(lp.eng_ts, 0)) >= ${cutoff}
    ORDER BY s.user_id = ${current} DESC, s.ts DESC LIMIT 1
  )`;
}

const visitValues = (p: Params, event: StoredEvent) =>
  VISIT_COLUMNS.map((column) => p.ref(column, event.visit[column]));

function insertEvent(p: Params, event: StoredEvent, newSessionId: number) {
  const values = visitValues(p, event);
  return `${activeSessionCte(p, event)}
  INSERT INTO events (ts, name, pathname, hostname, user_id, session_id, props, ${VISIT_COLUMNS.join(", ")})
  SELECT ${p.ref("ts", event.timestamp)}, ${p.ref("name", event.name)}, ${p.ref("path", event.pathname)},
    ${p.ref("host", event.hostname)}, coalesce(a.user_id, ${p.ref("uid", event.userId)}),
    coalesce(a.id, ${p.ref("sid", newSessionId)}), ${p.ref("props", propsJson(event.props))},
    ${VISIT_COLUMNS.map((column, i) => `coalesce(a.${column}, ${values[i]})`).join(", ")}
  FROM (SELECT 1) one LEFT JOIN a ON 1`;
}

function insertSession(p: Params, event: StoredEvent, newSessionId: number) {
  const pageview = event.name === "pageview";
  const page = pageview ? event.pathname : "";
  const host = pageview ? event.hostname : "";
  const bounce = pageview || !event.interactive ? 1 : 0;
  const values = visitValues(p, event);
  return `${activeSessionCte(p, event)}
  INSERT INTO sessions (id, user_id, start, ts, entry_page, entry_page_hostname, exit_page,
    exit_page_hostname, pageviews, events, duration, is_bounce, entry_props, last_pageview_id,
    ${VISIT_COLUMNS.join(", ")})
  SELECT ${p.ref("sid", newSessionId)}, ${p.ref("uid", event.userId)}, ${p.ref("ts", event.timestamp)},
    ${p.ref("ts", event.timestamp)}, ${p.ref("entry", page)}, ${p.ref("entry_host", host)},
    ${p.ref("entry", page)}, ${p.ref("entry_host", host)}, ${p.ref("pv", pageview ? 1 : 0)}, 1, 0,
    ${p.ref("bounce", bounce)}, ${p.ref("props", propsJson(event.props))},
    ${pageview ? "last_insert_rowid()" : "NULL"}, ${values.join(", ")}
  WHERE NOT EXISTS (SELECT 1 FROM a)`;
}

function updateSession(p: Params, event: StoredEvent, newSessionId: number) {
  const pv = p.ref("pv", event.name === "pageview" ? 1 : 0);
  const path = p.ref("path", event.pathname);
  const host = p.ref("host", event.hostname);
  const ts = p.ref("ts", event.timestamp);
  const interactive = p.ref("interactive", event.interactive ? 1 : 0);
  return `${activeSessionCte(p, event)}
  UPDATE sessions SET
    ts = ${ts},
    entry_page = CASE WHEN entry_page = '' AND ${pv} THEN ${path} ELSE entry_page END,
    entry_page_hostname = CASE WHEN entry_page_hostname = '' AND ${pv} THEN ${host} ELSE entry_page_hostname END,
    exit_page = CASE WHEN ${pv} THEN ${path} ELSE exit_page END,
    exit_page_hostname = CASE WHEN ${pv} THEN ${host} ELSE exit_page_hostname END,
    is_bounce = CASE WHEN is_bounce = 1
      THEN NOT (pageviews + ${pv} >= 2 OR (${interactive} AND NOT ${pv})) ELSE 0 END,
    duration = abs(${ts} - start),
    pageviews = pageviews + ${pv},
    events = events + 1,
    last_pageview_id = CASE WHEN ${pv} THEN last_insert_rowid() ELSE last_pageview_id END
  WHERE id = (SELECT id FROM a) AND id != ${p.ref("sid", newSessionId)}`;
}

const newSessionId = () => Math.floor(Math.random() * 2 ** 52) + 1;

export function recordEvent(db: D1Database, event: StoredEvent) {
  const sessionId = newSessionId();
  return db.batch(
    [insertEvent, insertSession, updateSession].map((build) => {
      const params = new Params();
      const sql = build(params, event, sessionId);
      return db.prepare(sql).bind(...params.values);
    }),
  );
}

function updateEngagement(p: Params, event: StoredEvent) {
  const sd = p.ref("sd", event.scrollDepth);
  return `${activeSessionCte(p, event)}
  UPDATE events SET
    sd = CASE WHEN ${sd} = 255 THEN coalesce(sd, 255)
      WHEN sd IS NULL OR sd = 255 THEN ${sd} ELSE max(sd, ${sd}) END,
    et = et + ${p.ref("et", event.engagementTime)},
    eng_ts = ${p.ref("ts", event.timestamp)}
  WHERE id = (SELECT last_pageview_id FROM a)
    AND pathname = ${p.ref("path", event.pathname)} AND hostname = ${p.ref("host", event.hostname)}`;
}

function insertEngagement(p: Params, event: StoredEvent) {
  const path = p.ref("path", event.pathname);
  const host = p.ref("host", event.hostname);
  const ts = p.ref("ts", event.timestamp);
  return `${activeSessionCte(p, event)}
  INSERT INTO events (ts, name, pathname, hostname, user_id, session_id, props, sd, et, eng_ts,
    ${VISIT_COLUMNS.join(", ")})
  SELECT ${ts}, 'engagement', ${path}, ${host}, a.user_id, a.id, ${p.ref("props", propsJson(event.props))},
    ${p.ref("sd", event.scrollDepth)}, ${p.ref("et", event.engagementTime)}, ${ts},
    ${VISIT_COLUMNS.map((column) => `a.${column}`).join(", ")}
  FROM a WHERE NOT EXISTS (
    SELECT 1 FROM events e WHERE e.id = a.last_pageview_id AND e.pathname = ${path} AND e.hostname = ${host}
  )`;
}

export function recordEngagement(db: D1Database, event: StoredEvent) {
  return db.batch(
    [updateEngagement, insertEngagement].map((build) => {
      const params = new Params();
      const sql = build(params, event);
      return db.prepare(sql).bind(...params.values);
    }),
  );
}
