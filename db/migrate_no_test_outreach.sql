-- Sledovanie jednorazového osobného outreach emailu pre registrovaných
-- používateľov, ktorí si ešte nespravili ani jeden test.
alter table users add column if not exists no_test_outreach_sent_at timestamptz;
