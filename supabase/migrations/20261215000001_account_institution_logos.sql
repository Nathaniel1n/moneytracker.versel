-- Add optional bank and mobile money institution metadata & logo/favicon URLs to accounts

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS institution_code text,
  ADD COLUMN IF NOT EXISTS institution_name text,
  ADD COLUMN IF NOT EXISTS logo_url text;
