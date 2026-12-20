ALTER TABLE subjects ADD COLUMN semester TEXT NOT NULL DEFAULT 'zimski' CHECK (semester IN ('zimski', 'letnji'));
ALTER TABLE subjects ADD COLUMN lecture_hours INTEGER NOT NULL DEFAULT 2 CHECK (lecture_hours = 2);
ALTER TABLE subjects ADD COLUMN exercise_hours INTEGER NOT NULL DEFAULT 2 CHECK (exercise_hours = 2);

ALTER TABLE moderators RENAME TO legacy_moderators;
CREATE TABLE moderators (
  user_id INTEGER NOT NULL REFERENCES users(id),
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  academic_year TEXT NOT NULL,
  profesor INTEGER NOT NULL DEFAULT 0 CHECK (profesor IN (0, 1)),
  PRIMARY KEY (user_id, subject_id, academic_year)
) STRICT;
-- Legacy assignments carried no seniority. Preserve access without granting professor privileges.
INSERT INTO moderators
  SELECT DISTINCT m.user_id, m.subject_id, r.academic_year, 0
  FROM legacy_moderators m JOIN subject_rules r ON r.subject_id = m.subject_id
  UNION
  SELECT DISTINCT m.user_id, m.subject_id, c.academic_year, 0
  FROM legacy_moderators m JOIN classes c ON c.subject_id = m.subject_id;
INSERT OR IGNORE INTO moderators
  SELECT user_id, subject_id, '2026/27', 0 FROM legacy_moderators;
DROP TABLE legacy_moderators;

ALTER TABLE subject_rules ADD COLUMN minimum_percent_p INTEGER CHECK (minimum_percent_p BETWEEN 0 AND 100);
ALTER TABLE subject_rules ADD COLUMN minimum_percent_v INTEGER CHECK (minimum_percent_v BETWEEN 0 AND 100);

CREATE TABLE teaching_periods (
  academic_year TEXT NOT NULL,
  semester TEXT NOT NULL CHECK (semester IN ('zimski', 'letnji')),
  date_from TEXT NOT NULL,
  date_to TEXT NOT NULL,
  PRIMARY KEY (academic_year, semester)
) STRICT;
INSERT INTO teaching_periods VALUES
  ('2025/26', 'zimski', '2025-10-27', '2026-02-06'),
  ('2025/26', 'letnji', '2026-03-16', '2026-06-04'),
  ('2026/27', 'zimski', '2026-09-28', '2026-12-25'),
  ('2026/27', 'letnji', '2027-03-01', '2027-05-28');

CREATE TABLE weekly_slots (
  id INTEGER PRIMARY KEY,
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  academic_year TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('P', 'V')),
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_time TEXT NOT NULL,
  duration INTEGER NOT NULL CHECK (duration BETWEEN 90 AND 240),
  teacher_id INTEGER REFERENCES users(id),
  room TEXT NOT NULL,
  date_from TEXT NOT NULL,
  date_to TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
) STRICT;
CREATE TABLE weekly_slot_groups (
  slot_id INTEGER NOT NULL REFERENCES weekly_slots(id),
  group_code TEXT NOT NULL REFERENCES groups(code),
  PRIMARY KEY (slot_id, group_code)
) STRICT;
ALTER TABLE classes ADD COLUMN teacher_id INTEGER REFERENCES users(id);
ALTER TABLE classes ADD COLUMN weekly_slot_id INTEGER REFERENCES weekly_slots(id);
CREATE INDEX assignments_by_subject_year ON moderators(subject_id, academic_year);
CREATE INDEX classes_by_slot ON classes(weekly_slot_id);

-- Remove only future, untouched short System Theory instances. Never remove attendance history.
CREATE TEMP TABLE removed_short_classes AS
  SELECT c.id FROM classes c JOIN subjects s ON s.id = c.subject_id
  WHERE s.name = 'Teorija sistema' AND c.kind = 'V' AND c.end_at - c.start_at = 2700000
    AND c.start_at > CAST(strftime('%s', 'now') AS INTEGER) * 1000
    AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.class_id = c.id AND a.status IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM attendance_changes h WHERE h.class_id = c.id);
DELETE FROM attendance_qr WHERE class_id IN (SELECT id FROM removed_short_classes);
DELETE FROM attendance WHERE class_id IN (SELECT id FROM removed_short_classes);
DELETE FROM class_groups WHERE class_id IN (SELECT id FROM removed_short_classes);
DELETE FROM classes WHERE id IN (SELECT id FROM removed_short_classes);
DROP TABLE removed_short_classes;
