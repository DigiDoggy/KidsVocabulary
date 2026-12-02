-- Toddler games of milestone 13 (tracing, first sound, colouring): switched on for every child by default.
alter table toddler_settings alter column games
    set default 'LETTER_INTRO,FIND_LETTER,NUMBERS,FIND_NUMBER,TRACING,FIRST_SOUND,COLOURING';
update toddler_settings set games = case when games = '' then 'TRACING,FIRST_SOUND,COLOURING'
                                         else games || ',TRACING,FIRST_SOUND,COLOURING' end
    where games not like '%COLOURING%';

-- Finished colouring pictures for the album: the glyph and the palette index of every region, in region order.
create table colouring (
    id       bigserial   primary key,
    child_id bigint      not null references child (id),
    glyph    varchar(4)  not null,
    colours  varchar(64) not null,
    made_at  timestamptz not null
);
create index ix_colouring_child on colouring (child_id, id);
