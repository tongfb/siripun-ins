-- INS Check 2.0 — Initial D1 Schema (Analytics, Funnel, Atomic Budget Guard, Admin)

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_ts_utc INTEGER NOT NULL,
  updated_by TEXT NOT NULL DEFAULT 'system'
);

INSERT OR IGNORE INTO app_config (key, value, updated_ts_utc, updated_by) VALUES
  ('ai_daily_neuron_cap', '2000', unixepoch(), 'system'),
  ('ai_kill_switch', 'false', unixepoch(), 'system'),
  ('ai_model_id', '@cf/meta/llama-4-scout-17b-16e-instruct', unixepoch(), 'system'),
  ('ai_est_neurons_per_req', '55', unixepoch(), 'system'),
  ('ai_rate_limit_hourly', '5', unixepoch(), 'system'),
  ('ai_rate_limit_daily', '15', unixepoch(), 'system');

CREATE TABLE IF NOT EXISTS ai_budget_daily (
  day_utc TEXT PRIMARY KEY,
  reserved_neurons INTEGER NOT NULL DEFAULT 0,
  actual_neurons INTEGER NOT NULL DEFAULT 0,
  calls_reserved INTEGER NOT NULL DEFAULT 0,
  calls_completed INTEGER NOT NULL DEFAULT 0,
  calls_failed INTEGER NOT NULL DEFAULT 0,
  quota_blocked_human INTEGER NOT NULL DEFAULT 0,
  first_blocked_ts_utc INTEGER,
  updated_ts_utc INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_client_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  cnt INTEGER NOT NULL DEFAULT 0,
  expires_ts_utc INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_expires ON ai_client_rate_limits(expires_ts_utc);

CREATE TABLE IF NOT EXISTS usage_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts_utc INTEGER NOT NULL,
  day_th TEXT NOT NULL,
  hour_th INTEGER NOT NULL,
  dow_th INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  lang TEXT NOT NULL,
  dataset_ver TEXT NOT NULL,
  scan_status TEXT NOT NULL,
  ai_used INTEGER NOT NULL DEFAULT 0,
  ins_count INTEGER NOT NULL DEFAULT 0,
  device_class TEXT NOT NULL,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  ref_host TEXT,
  ephemeral_session TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_day_type ON usage_events(day_th, event_type);
CREATE INDEX IF NOT EXISTS idx_events_ts ON usage_events(ts_utc);

CREATE TABLE IF NOT EXISTS event_ins_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES usage_events(id) ON DELETE CASCADE,
  day_th TEXT NOT NULL,
  canonical_ins TEXT NOT NULL,
  detect_method TEXT NOT NULL,
  is_found INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_items_event ON event_ins_items(event_id);
CREATE INDEX IF NOT EXISTS idx_items_ins_day ON event_ins_items(canonical_ins, day_th);

CREATE TABLE IF NOT EXISTS funnel_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts_utc INTEGER NOT NULL,
  day_th TEXT NOT NULL,
  ephemeral_session TEXT NOT NULL,
  step TEXT NOT NULL,
  lang TEXT NOT NULL,
  device_class TEXT NOT NULL,
  meta_code TEXT
);
CREATE INDEX IF NOT EXISTS idx_funnel_day_step ON funnel_events(day_th, step);

CREATE TABLE IF NOT EXISTS not_found_terms (
  day_th TEXT NOT NULL,
  lang TEXT NOT NULL,
  term_sanitized TEXT NOT NULL,
  cnt INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day_th, lang, term_sanitized)
);

CREATE TABLE IF NOT EXISTS hourly_summary (
  day_th TEXT NOT NULL,
  hour_th INTEGER NOT NULL,
  dow_th INTEGER NOT NULL,
  lang TEXT NOT NULL,
  event_type TEXT NOT NULL,
  device_class TEXT NOT NULL,
  events_cnt INTEGER NOT NULL DEFAULT 0,
  ocr_found_cnt INTEGER NOT NULL DEFAULT 0,
  ocr_no_ins_cnt INTEGER NOT NULL DEFAULT 0,
  ocr_unreadable_cnt INTEGER NOT NULL DEFAULT 0,
  ai_used_cnt INTEGER NOT NULL DEFAULT 0,
  ai_quota_blocked_cnt INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day_th, hour_th, lang, event_type, device_class)
);

CREATE TABLE IF NOT EXISTS daily_summary (
  day_th TEXT NOT NULL,
  lang TEXT NOT NULL,
  event_type TEXT NOT NULL,
  device_class TEXT NOT NULL,
  utm_source TEXT NOT NULL DEFAULT '',
  utm_medium TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  events_cnt INTEGER NOT NULL DEFAULT 0,
  total_ins_cnt INTEGER NOT NULL DEFAULT 0,
  ai_used_cnt INTEGER NOT NULL DEFAULT 0,
  ai_quota_blocked_cnt INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day_th, lang, event_type, device_class, utm_source, utm_medium, utm_campaign)
);

CREATE TABLE IF NOT EXISTS daily_ins_stats (
  day_th TEXT NOT NULL,
  canonical_ins TEXT NOT NULL,
  event_type TEXT NOT NULL,
  lang TEXT NOT NULL,
  cnt INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day_th, canonical_ins, event_type, lang)
);

CREATE TABLE IF NOT EXISTS daily_ins_cooccurrence (
  day_th TEXT NOT NULL,
  ins_a TEXT NOT NULL,
  ins_b TEXT NOT NULL,
  lang TEXT NOT NULL,
  cnt INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day_th, ins_a, ins_b, lang)
);

CREATE TABLE IF NOT EXISTS daily_funnel_summary (
  day_th TEXT NOT NULL,
  step TEXT NOT NULL,
  lang TEXT NOT NULL,
  device_class TEXT NOT NULL,
  events_cnt INTEGER NOT NULL DEFAULT 0,
  unique_sessions INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day_th, step, lang, device_class)
);

CREATE TABLE IF NOT EXISTS report_presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  config_json TEXT NOT NULL,
  created_ts_utc INTEGER NOT NULL,
  updated_ts_utc INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts_utc INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  dataset_lang TEXT,
  version TEXT,
  detail_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_logs(ts_utc);
