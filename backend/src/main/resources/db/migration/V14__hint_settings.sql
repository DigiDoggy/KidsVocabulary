-- The parent can turn hints off per exercise; all of them are on by default.
alter table child add column hints_training boolean not null default true;
alter table child add column hints_garden boolean not null default true;
alter table child add column hints_word_search boolean not null default true;
alter table child add column hints_toddler boolean not null default true;
