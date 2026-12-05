-- Krátky 1-otázkový prieskum "prečo nekupuješ" zobrazený pri zatvorení
-- paywallu bez kúpy. email je nepovinný (aj anonymní návštevníci môžu
-- odpovedať), reason_code je jedna z pevných možností, reason_text len
-- pri voľbe "iný dôvod".
create table if not exists paywall_exit_survey (
  id bigserial primary key,
  email text,
  paywall_type text,
  reason_code text not null,
  reason_text text,
  created_at timestamptz not null default now()
);
create index if not exists idx_paywall_exit_survey_created_at on paywall_exit_survey(created_at);
