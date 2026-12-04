-- Keep extracted document text in Postgres so resource analysis survives
-- Render deploys and restarts that replace the service filesystem.

alter table teachers
  add column if not exists student_book_extraction jsonb,
  add column if not exists teachers_guide_extraction jsonb;
