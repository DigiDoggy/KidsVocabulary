-- New toddler game "find the number": switched on for every child, like the other games by default.
alter table toddler_settings alter column games set default 'LETTER_INTRO,FIND_LETTER,NUMBERS,FIND_NUMBER';
update toddler_settings set games = case when games = '' then 'FIND_NUMBER' else games || ',FIND_NUMBER' end
    where games not like '%FIND_NUMBER%';
