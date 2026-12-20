CREATE INDEX classes_by_date ON classes(date, start_at);
CREATE INDEX attendance_by_student ON attendance(student_id, class_id);
CREATE INDEX enrollments_by_subject ON enrollments(subject_id);

CREATE TRIGGER moderator_department_check
BEFORE INSERT ON moderators
WHEN NOT EXISTS (
  SELECT 1 FROM users u JOIN subjects s ON s.department = u.department
  WHERE u.id = NEW.user_id AND s.id = NEW.subject_id AND u.role = 'moderator'
)
BEGIN
  SELECT RAISE(ABORT, 'Moderator mora biti sa katedre predmeta.');
END;
