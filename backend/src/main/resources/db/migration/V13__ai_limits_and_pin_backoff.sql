-- Which account caused a provider call, so calls can be capped per account and day.
alter table ai_request_log add column parent_id bigint references parent_account (id) on delete set null;
create index ai_request_log_parent_created on ai_request_log (parent_id, created_at);

-- PIN locks in a row: every further lock lasts twice as long (reset by a correct PIN).
alter table parent_account add column pin_lock_count int not null default 0;
