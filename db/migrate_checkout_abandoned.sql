-- Sledovanie follow-up emailu pri opustenom Stripe checkoute (nedokončená
-- platba Premium/Elite), aby sa posielal max raz za 3 dni na ten istý email.
alter table users add column if not exists checkout_abandoned_email_sent_at timestamptz;
