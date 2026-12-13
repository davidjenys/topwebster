-- BestWeby schéma (Postgres 16). Spouštět v databázi `bestweby` (ne v databázi Pokerprize).
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS clients (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  name          text,
  company       text,
  ico           text,
  dic           text,
  country       char(2) NOT NULL DEFAULT 'CZ',
  lang          text NOT NULL DEFAULT 'cs',
  billing       jsonb NOT NULL DEFAULT '{}'::jsonb,
  consent_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id            text PRIMARY KEY,                          -- BW-2027-0001
  client_id     uuid NOT NULL REFERENCES clients(id),
  status        text NOT NULL DEFAULT 'NEW_LEAD',
  package       text,                                      -- vizitka | firemni | system
  lang          text NOT NULL DEFAULT 'cs',
  intake        jsonb NOT NULL DEFAULT '{}'::jsonb,        -- výstup submit_brief
  quote         jsonb,                                     -- položky, cena, termín
  price_eur     numeric(10,2),
  deadline      date,
  review_rounds int NOT NULL DEFAULT 0,
  token_budget  int,
  tokens_used   int NOT NULL DEFAULT 0,
  needs_action  boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status) WHERE needs_action;

CREATE TABLE IF NOT EXISTS order_events (
  id         bigserial PRIMARY KEY,
  order_id   text NOT NULL REFERENCES orders(id),
  from_state text,
  to_state   text,
  actor      text NOT NULL,                                -- client | agent:<name> | owner | system
  note       text,
  data       jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contracts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     text NOT NULL REFERENCES orders(id),
  version      int NOT NULL DEFAULT 1,
  pdf_sha256   text NOT NULL,
  pdf_url      text NOT NULL,
  token_hash   text NOT NULL,                              -- hash odkazu k přijetí
  otp_hash     text,
  otp_expires  timestamptz,
  otp_attempts int NOT NULL DEFAULT 0,
  accepted_at  timestamptz,
  accepted_ip  inet,
  accepted_ua  text,
  expires_at   timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      text NOT NULL REFERENCES orders(id),
  kind          text NOT NULL CHECK (kind IN ('deposit','final')),
  external_id   text,                                      -- Fakturoid id
  number        text,
  amount        numeric(10,2) NOT NULL,
  currency      char(3) NOT NULL DEFAULT 'EUR',
  status        text NOT NULL DEFAULT 'open',              -- open | paid | overdue | cancelled
  due_date      date,
  paid_at       timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, kind)                                  -- idempotence
);

CREATE TABLE IF NOT EXISTS gates (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    text REFERENCES orders(id),
  gate        text NOT NULL CHECK (gate IN ('G1','G2','G3','G4','G5')),
  summary     text NOT NULL,
  recommendation text NOT NULL,
  risks       text,
  decision    text,                                        -- approve | modify | reject
  decided_note text,
  decided_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reviews (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    text NOT NULL UNIQUE REFERENCES orders(id),
  rating      int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 10 AND 2000),
  display_name text,
  lang        text NOT NULL,
  status      text NOT NULL DEFAULT 'pending',             -- pending | published | rejected (jen spam/vulgarity/OÚ třetích osob)
  reject_reason text,
  reply       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);

CREATE TABLE IF NOT EXISTS chat_sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lang        text NOT NULL,
  messages    jsonb NOT NULL DEFAULT '[]'::jsonb,
  order_id    text REFERENCES orders(id),
  ip_hash     text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL DEFAULT now() + interval '90 days'
);

CREATE TABLE IF NOT EXISTS usage_ledger (
  month       char(7) NOT NULL,                            -- 2027-01
  provider    text NOT NULL,                               -- anthropic
  input_tokens bigint NOT NULL DEFAULT 0,
  output_tokens bigint NOT NULL DEFAULT 0,
  cost_eur    numeric(10,4) NOT NULL DEFAULT 0,
  PRIMARY KEY (month, provider)
);

CREATE TABLE IF NOT EXISTS alerts (
  id          bigserial PRIMARY KEY,
  sev         int NOT NULL CHECK (sev BETWEEN 1 AND 4),
  key         text NOT NULL,                               -- deduplikační klíč
  title       text NOT NULL,
  impact      text,
  cause       text,
  remedy      text,
  done        text,
  waiting_for text,
  resolved_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS alerts_key_idx ON alerts(key, created_at DESC);

CREATE TABLE IF NOT EXISTS webhook_events (
  provider    text NOT NULL,
  event_id    text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)                         -- idempotence webhooků
);

-- Retence (spouští denně ops workflow): smaže chaty bez zakázky po 90 dnech
-- DELETE FROM chat_sessions WHERE order_id IS NULL AND expires_at < now();
