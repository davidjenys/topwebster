-- 002: atomické číslování zakázek, text smlouvy, log zpráv, spotřeba bran, upomínky, GDPR.

-- Číslo zakázky BW-RRRR-NNNN bez kolizí při souběhu (dříve count(*)+1).
CREATE TABLE IF NOT EXISTS order_counters (
  year int PRIMARY KEY,
  n    int NOT NULL
);
INSERT INTO order_counters (year, n)
  SELECT split_part(id, '-', 2)::int, max(split_part(id, '-', 3)::int) FROM orders WHERE id ~ '^BW-\d{4}-\d{4}$' GROUP BY 1
ON CONFLICT (year) DO UPDATE SET n = GREATEST(order_counters.n, EXCLUDED.n);

-- Klient musí vidět přesně ten text, se kterým souhlasí (hash se počítá z tohoto textu).
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS contract_md text;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS otp_sends int NOT NULL DEFAULT 0;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS superseded_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS contracts_one_active ON contracts(order_id) WHERE superseded_at IS NULL AND accepted_at IS NULL;

-- Brána: kdy si rozhodnutí převzal orchestrátor + poznámka z formuláře.
ALTER TABLE gates ADD COLUMN IF NOT EXISTS consumed_at timestamptz;
ALTER TABLE gates ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT now() + interval '72 hours';
CREATE INDEX IF NOT EXISTS gates_open_idx ON gates(created_at) WHERE decision IS NULL;

-- Upomínky faktur.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS reminders_sent int NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS last_reminder_at timestamptz;

-- Kopie odeslaných zpráv klientům (důkaz komunikace, ADR 0010).
CREATE TABLE IF NOT EXISTS messages (
  id          bigserial PRIMARY KEY,
  order_id    text REFERENCES orders(id),
  kind        text NOT NULL CHECK (kind IN ('transactional','reminder','review_request')),
  subject     text NOT NULL,
  body        text NOT NULL,
  idem_key    text UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- GDPR: anonymizovaný klient (výmaz bez porušení zákonné archivace faktur/smluv).
ALTER TABLE clients ADD COLUMN IF NOT EXISTS anonymized_at timestamptz;

CREATE INDEX IF NOT EXISTS order_events_order_idx ON order_events(order_id, created_at);
CREATE INDEX IF NOT EXISTS reviews_status_idx ON reviews(status, published_at DESC);
