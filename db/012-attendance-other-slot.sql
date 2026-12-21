-- A student enrolled in the subject may check in to another group's class. That row is a guest row;
-- the student's own class in the same week is marked present and both rows point to each other.
ALTER TABLE attendance ADD COLUMN guest INTEGER NOT NULL DEFAULT 0 CHECK (guest IN (0, 1));
ALTER TABLE attendance ADD COLUMN linked_class_id INTEGER REFERENCES classes(id);
