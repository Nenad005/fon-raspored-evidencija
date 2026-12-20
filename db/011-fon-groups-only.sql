-- Students now use only the groups from the FON timetable; remove the generated G groups.
CREATE TEMP TABLE generated_groups AS SELECT DISTINCT group_code AS code FROM listening_group_ranges;

DELETE FROM weekly_slot_groups WHERE group_code IN (SELECT code FROM generated_groups);
DELETE FROM class_groups WHERE group_code IN (SELECT code FROM generated_groups);
DELETE FROM enrollment_groups WHERE group_code IN (SELECT code FROM generated_groups);
DELETE FROM attendance WHERE status IS NULL AND group_code IN (SELECT code FROM generated_groups)
  AND NOT EXISTS (SELECT 1 FROM attendance_changes h WHERE h.class_id = attendance.class_id AND h.student_id = attendance.student_id);
UPDATE users SET group_code = NULL WHERE group_code IN (SELECT code FROM generated_groups);
DROP TABLE student_year_groups;
DROP TABLE listening_group_ranges;
-- Recorded attendance keeps its historical group label.
DELETE FROM groups WHERE code IN (SELECT code FROM generated_groups)
  AND NOT EXISTS (SELECT 1 FROM attendance WHERE attendance.group_code = groups.code);

DROP TABLE generated_groups;
