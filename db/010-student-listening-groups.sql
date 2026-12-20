ALTER TABLE users ADD COLUMN program TEXT CHECK (program IN ('ISiT', 'MiO'));

CREATE TABLE subject_study_years (
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  program TEXT NOT NULL CHECK (program IN ('ISiT', 'MiO')),
  study_year INTEGER NOT NULL CHECK (study_year BETWEEN 1 AND 4),
  PRIMARY KEY (subject_id, program, study_year)
) STRICT;

CREATE TABLE student_year_groups (
  student_id INTEGER NOT NULL REFERENCES users(id),
  academic_year TEXT NOT NULL,
  study_year INTEGER NOT NULL CHECK (study_year BETWEEN 1 AND 4),
  group_code TEXT NOT NULL REFERENCES groups(code),
  PRIMARY KEY (student_id, academic_year, study_year)
) STRICT;

CREATE TABLE listening_group_ranges (
  academic_year TEXT NOT NULL,
  study_year INTEGER NOT NULL CHECK (study_year BETWEEN 1 AND 4),
  program TEXT NOT NULL CHECK (program IN ('ISiT', 'MiO')),
  group_code TEXT NOT NULL REFERENCES groups(code),
  lower_prefix TEXT NOT NULL,
  upper_prefix TEXT,
  PRIMARY KEY (academic_year, study_year, program, group_code)
) STRICT;
