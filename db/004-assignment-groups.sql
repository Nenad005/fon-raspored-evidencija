ALTER TABLE attendance ADD COLUMN group_code TEXT REFERENCES groups(code);

UPDATE attendance SET group_code = (
  SELECT group_code FROM users WHERE users.id = attendance.student_id
);

CREATE TABLE enrollment_groups (
  student_id INTEGER NOT NULL,
  subject_id INTEGER NOT NULL,
  academic_year TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('P', 'V')),
  group_code TEXT NOT NULL REFERENCES groups(code),
  PRIMARY KEY (student_id, subject_id, academic_year, kind),
  FOREIGN KEY (student_id, subject_id, academic_year)
    REFERENCES enrollments(student_id, subject_id, academic_year)
) STRICT;

CREATE VIEW class_members AS
SELECT DISTINCT c.id AS class_id, e.student_id, g.group_code, c.start_at
FROM classes c
JOIN enrollments e ON e.subject_id = c.subject_id AND e.academic_year = c.academic_year
JOIN users u ON u.id = e.student_id AND u.role = 'student'
LEFT JOIN enrollment_groups eg ON eg.student_id = e.student_id AND eg.subject_id = e.subject_id
  AND eg.academic_year = e.academic_year AND eg.kind = c.kind
JOIN class_groups g ON g.class_id = c.id AND g.group_code = COALESCE(eg.group_code, u.group_code);
