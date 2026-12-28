-- 0008_profile_photo.sql
--
-- Profile photo persistence, 8.3.2.
--
-- A learner may upload one profile photo. The photo is stored privately in the
-- evidence bucket under their own prefix and served by signed URL, so nobody can
-- recover a photo by guessing a path. Only the photo's owner may upload or view
-- their own photo.

alter table learners
  add column if not exists photo_path text;

comment on column learners.photo_path is
  'Storage path of the learner profile photo in the evidence bucket. Served only by signed URL.';