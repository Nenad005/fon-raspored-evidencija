-- Preserve effective assignments, not an unrelated default on historical enrollments.
INSERT OR IGNORE INTO enrollment_groups (student_id, subject_id, academic_year, kind, group_code)
SELECT DISTINCT m.student_id, c.subject_id, c.academic_year, c.kind, m.group_code
FROM class_members m JOIN classes c ON c.id = m.class_id;

DROP VIEW class_members;
ALTER TABLE users DROP COLUMN group_code;

CREATE VIEW class_members AS
SELECT c.id AS class_id, eg.student_id, eg.group_code, c.start_at
FROM classes c
JOIN class_groups g ON g.class_id = c.id
JOIN enrollment_groups eg ON eg.subject_id = c.subject_id AND eg.academic_year = c.academic_year
  AND eg.kind = c.kind AND eg.group_code = g.group_code
JOIN users u ON u.id = eg.student_id AND u.role = 'student';

CREATE INDEX enrollment_groups_by_class ON enrollment_groups(subject_id, academic_year, kind, group_code);
