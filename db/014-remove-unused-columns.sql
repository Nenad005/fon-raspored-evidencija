-- P and V always have two teaching hours, the minimum is a percentage, and teachers are not stored per class.
ALTER TABLE subjects DROP COLUMN lecture_hours;
ALTER TABLE subjects DROP COLUMN exercise_hours;
ALTER TABLE subject_rules DROP COLUMN lecture_hours;
ALTER TABLE subject_rules DROP COLUMN exercise_hours;
ALTER TABLE subject_rules DROP COLUMN min_lectures;
ALTER TABLE subject_rules DROP COLUMN min_exercises;
ALTER TABLE classes DROP COLUMN teacher_id;
ALTER TABLE weekly_slots DROP COLUMN teacher_id;
