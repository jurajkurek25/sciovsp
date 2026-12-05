-- Mikro-anketa po teste (👍/👎) -- zachytáva vnímanú hodnotu nezávisle
-- od rozhodnutia platiť, hneď po dokončení testu.
create table if not exists test_feedback (
  id bigserial primary key,
  email text,
  rating text not null,
  mode text,
  created_at timestamptz not null default now()
);
create index if not exists idx_test_feedback_created_at on test_feedback(created_at);
