-- Toddler games of milestone 14 (sorting, counting, memory pairs, puzzle, shadows): switched on for every child.
alter table toddler_settings alter column games
    set default 'LETTER_INTRO,FIND_LETTER,NUMBERS,FIND_NUMBER,TRACING,FIRST_SOUND,COLOURING,SORTING,COUNTING,MEMORY,PUZZLE,SHADOWS';
update toddler_settings set games = case when games = '' then 'SORTING,COUNTING,MEMORY,PUZZLE,SHADOWS'
                                         else games || ',SORTING,COUNTING,MEMORY,PUZZLE,SHADOWS' end
    where games not like '%SHADOWS%';
