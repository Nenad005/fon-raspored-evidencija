CREATE TABLE departments (code TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;

CREATE TABLE groups (
  code TEXT PRIMARY KEY,
  year INTEGER NOT NULL CHECK (year BETWEEN 1 AND 4),
  program TEXT NOT NULL,
  module TEXT
) STRICT;

CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('student', 'moderator', 'admin')),
  department TEXT REFERENCES departments(code),
  group_code TEXT REFERENCES groups(code),
  credential TEXT NOT NULL,
  activated INTEGER NOT NULL DEFAULT 0 CHECK (activated IN (0, 1))
) STRICT;

CREATE TABLE auth_sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE TABLE subjects (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  department TEXT REFERENCES departments(code)
) STRICT;

CREATE TABLE enrollments (
  student_id INTEGER NOT NULL REFERENCES users(id),
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  academic_year TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (student_id, subject_id, academic_year)
) STRICT;

CREATE TABLE subject_rules (
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  academic_year TEXT NOT NULL,
  lecture_hours INTEGER,
  exercise_hours INTEGER,
  min_lectures INTEGER CHECK (min_lectures >= 0),
  min_exercises INTEGER CHECK (min_exercises >= 0),
  PRIMARY KEY (subject_id, academic_year)
) STRICT;

CREATE TABLE moderators (
  user_id INTEGER NOT NULL REFERENCES users(id),
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  PRIMARY KEY (user_id, subject_id)
) STRICT;

CREATE TABLE non_teaching_days (
  date TEXT PRIMARY KEY,
  name TEXT NOT NULL
) STRICT;

CREATE TABLE classes (
  id INTEGER PRIMARY KEY,
  source_key TEXT UNIQUE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  academic_year TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('P', 'V')),
  date TEXT NOT NULL,
  start_at INTEGER NOT NULL,
  end_at INTEGER NOT NULL CHECK (end_at > start_at),
  room TEXT NOT NULL
) STRICT;

CREATE TABLE class_groups (
  class_id INTEGER NOT NULL REFERENCES classes(id),
  group_code TEXT NOT NULL REFERENCES groups(code),
  PRIMARY KEY (class_id, group_code)
) STRICT;

CREATE TABLE attendance (
  class_id INTEGER NOT NULL REFERENCES classes(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  tracked INTEGER NOT NULL CHECK (tracked IN (0, 1)),
  status TEXT CHECK (status IN ('present', 'absent')),
  PRIMARY KEY (class_id, student_id)
) STRICT;

CREATE TABLE attendance_changes (
  id INTEGER PRIMARY KEY,
  class_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  previous TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent')),
  reason TEXT NOT NULL,
  changed_by INTEGER NOT NULL REFERENCES users(id),
  changed_at INTEGER NOT NULL,
  FOREIGN KEY (class_id, student_id) REFERENCES attendance(class_id, student_id)
) STRICT;
