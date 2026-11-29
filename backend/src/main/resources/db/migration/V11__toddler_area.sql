-- Toddler area (ages 2-4): per-child settings, letter and digit progress, play time per day, stickers.

create table toddler_settings (
    child_id      bigint      primary key references child (id),
    area          varchar(8)  not null default 'AUTO' check (area in ('AUTO', 'TODDLER', 'SCHOOL')),
    letters_lang  varchar(5)  references language (code),          -- null = the child's native language
    daily_minutes smallint    not null default 10 check (daily_minutes between 0 and 120),  -- 0 = no limit
    games         varchar(200) not null default 'LETTER_INTRO,FIND_LETTER,NUMBERS'
);

-- One row per letter (per letters language) or digit the child has met.
-- last_results: the latest first-tap results, oldest first, at most three ('1' right, '0' wrong).
create table toddler_progress (
    child_id     bigint      not null references child (id),
    kind         varchar(6)  not null check (kind in ('LETTER', 'DIGIT')),
    lang         varchar(5)  not null,                              -- '*' for digits
    item         varchar(4)  not null,
    last_results varchar(3)  not null default '',
    updated_at   timestamptz not null,
    primary key (child_id, kind, lang, item)
);

create table toddler_day (
    child_id       bigint  not null references child (id),
    day            date    not null,
    seconds_played integer not null default 0,
    extra_seconds  integer not null default 0,                     -- time the parent added for that day
    primary key (child_id, day)
);

create table sticker (
    id        bigserial   primary key,
    child_id  bigint      not null references child (id),
    emoji     varchar(16) not null,
    earned_at timestamptz not null
);
create index ix_sticker_child on sticker (child_id, id);
