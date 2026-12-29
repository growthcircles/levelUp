-- 0027_daily_challenge_items_is_repeat.sql
--
-- Marks an item as a Quick Refresh repeat so the served payload can show the
-- "Today's Learning" / "Quick Refresh" section labels (spec section 4).
alter table "DailyChallenge_items" add column if not exists is_repeat boolean not null default false;
