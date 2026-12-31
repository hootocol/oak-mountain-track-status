-- Clinic types (user, 2026-12-31; PLAN D54): a race's clinics are a list,
-- each a clinic or a strider clinic with its own coach, kept as JSON
-- (`shared/clinics.ts`), earliest first. Every clinic so far was Coach
-- Donna's. Only this code read the old fields, so they go in the same
-- release (the user's call; CLAUDE.md): a rollback past this breaks the
-- schedule until deployed forward again.
ALTER TABLE race ADD COLUMN clinics TEXT NOT NULL DEFAULT '[]';

UPDATE race
SET clinics = json_array(
  json_object('kind', 'clinic', 'start', clinic_start, 'end', clinic_end, 'coach', 'Coach Donna')
)
WHERE clinic_start IS NOT NULL AND clinic_end IS NOT NULL;

ALTER TABLE race DROP COLUMN clinic_start;
ALTER TABLE race DROP COLUMN clinic_end;
