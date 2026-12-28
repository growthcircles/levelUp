-- Bursts belong to one programme, so each course has its own daily burst.
alter table bursts
  add column if not exists programme_id uuid references programmes(id) on delete cascade;

-- Backfill existing bursts from the first item's question programme.
update bursts b
set programme_id = sub.programme_id
from (
  select distinct on (bi.burst_id) bi.burst_id, q.programme_id
  from burst_items bi
  join questions q on q.id = bi.question_id
  order by bi.burst_id, bi.position
) sub
where b.id = sub.burst_id and b.programme_id is null;

alter table bursts drop constraint if exists bursts_unique_per_day;

create unique index if not exists bursts_unique_per_day_programme
  on bursts (
    learner_id,
    local_date,
    coalesce(programme_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );
create index if not exists bursts_programme_idx on bursts (programme_id);

-- Missions whose evidence is only a written caption should not ask for a photo.
update missions m
set evidence_type = 'text_only'
from programmes p
where m.programme_id = p.id
  and p.name in (
    'Giving Feedback Well',
    'Communication That Lands',
    'Emotional Intelligence at Work'
  );
