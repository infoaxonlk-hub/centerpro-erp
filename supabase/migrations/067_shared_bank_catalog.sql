BEGIN;

-- Shared, read-only bank directory used by every CenterPro business.
-- Keep payment_banks organization-scoped: bank_accounts.bank_id still points
-- to that tenant-owned row, so existing bank accounts and ledger history remain intact.
CREATE TABLE public.bank_catalog (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z][A-Z0-9_-]{1,39}$'),
  name text NOT NULL UNIQUE CHECK (length(trim(name)) BETWEEN 2 AND 120),
  sort_order integer NOT NULL DEFAULT 100 CHECK (sort_order >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.bank_catalog ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.bank_catalog FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.bank_catalog TO authenticated;

CREATE POLICY bank_catalog_read_authenticated
  ON public.bank_catalog
  FOR SELECT
  TO authenticated
  USING (true);

-- Seed the Sri Lankan banks already maintained in the original CenterPro
-- bank list. The codes are stable keys; labels/order can be updated centrally.
INSERT INTO public.bank_catalog (code, name, sort_order)
VALUES
  ('AMANA', 'Amana Bank', 10),
  ('BOC', 'Bank of Ceylon', 20),
  ('CARGILLS', 'Cargills Bank', 30),
  ('COMMERCIAL', 'Commercial Bank', 40),
  ('DFCC', 'DFCC Bank', 50),
  ('HNB', 'Hatton National Bank', 60),
  ('NDB', 'NDB Bank', 70),
  ('NSB', 'National Savings Bank', 80),
  ('NTB', 'Nations Trust Bank', 90),
  ('PANASIA', 'Pan Asia Bank', 100),
  ('PEOPLES', 'People''s Bank', 110),
  ('SAMPATH', 'Sampath Bank', 120),
  ('SEYLAN', 'Seylan Bank', 130),
  ('UNION', 'Union Bank', 140)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    sort_order = EXCLUDED.sort_order,
    is_active = true;

NOTIFY pgrst, 'reload schema';
COMMIT;
