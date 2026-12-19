-- 004: reference dodaných webů. Zveřejnění jen se souhlasem klienta (dobrovolné zaškrtnutí při přijetí nabídky,
-- nebo později e-mailem). Souhlas jde kdykoli odvolat → withdrawn_at, web se obnoví bez reference.
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS reference_opt_in boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS reference_consent_at timestamptz;

CREATE TABLE IF NOT EXISTS site_references (
  order_id     text PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  url          text NOT NULL CHECK (url ~ '^https://[^[:space:]]+$' AND length(url) <= 300),
  title        text NOT NULL CHECK (length(title) BETWEEN 2 AND 80),
  summary      jsonb NOT NULL DEFAULT '{}'::jsonb,           -- { "cs": "…", "sk": "…", "en": "…" }
  pkg          text NOT NULL CHECK (pkg IN ('system', 'firemni', 'vizitka')),
  launched_at  date NOT NULL DEFAULT current_date,
  published_at timestamptz,
  withdrawn_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS site_references_public ON site_references (published_at) WHERE published_at IS NOT NULL AND withdrawn_at IS NULL;
