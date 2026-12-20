-- Reconstruct recurring templates from known dated classes, never infer teaching staff.
INSERT INTO weekly_slots (subject_id, academic_year, kind, weekday, start_time, duration, room, date_from, date_to)
SELECT c.subject_id, c.academic_year, c.kind,
  ((CAST(strftime('%w', c.date) AS INTEGER) + 6) % 7) + 1,
  strftime('%H:%M', c.start_at / 1000, 'unixepoch', CASE WHEN c.date >= date(substr(c.date, 1, 4) || '-04-01', 'weekday 0', '-7 days')
    AND c.date < date(substr(c.date, 1, 4) || '-11-01', 'weekday 0', '-7 days') THEN '+2 hours' ELSE '+1 hour' END),
  CAST((c.end_at - c.start_at) / 60000 AS INTEGER), c.room, MIN(c.date), MAX(c.date)
FROM classes c
WHERE c.weekly_slot_id IS NULL AND c.end_at - c.start_at BETWEEN 5400000 AND 14400000
GROUP BY c.subject_id, c.academic_year, c.kind, strftime('%w', c.date),
  strftime('%H:%M', c.start_at / 1000, 'unixepoch', CASE WHEN c.date >= date(substr(c.date, 1, 4) || '-04-01', 'weekday 0', '-7 days')
    AND c.date < date(substr(c.date, 1, 4) || '-11-01', 'weekday 0', '-7 days') THEN '+2 hours' ELSE '+1 hour' END), c.end_at - c.start_at, c.room;

UPDATE classes SET weekly_slot_id = (
  SELECT w.id FROM weekly_slots w
  WHERE w.subject_id = classes.subject_id AND w.academic_year = classes.academic_year
    AND w.kind = classes.kind AND w.weekday = ((CAST(strftime('%w', classes.date) AS INTEGER) + 6) % 7) + 1
    AND w.start_time = strftime('%H:%M', classes.start_at / 1000, 'unixepoch', CASE WHEN classes.date >= date(substr(classes.date, 1, 4) || '-04-01', 'weekday 0', '-7 days')
      AND classes.date < date(substr(classes.date, 1, 4) || '-11-01', 'weekday 0', '-7 days') THEN '+2 hours' ELSE '+1 hour' END)
    AND w.duration = CAST((classes.end_at - classes.start_at) / 60000 AS INTEGER)
    AND w.room = classes.room AND classes.date BETWEEN w.date_from AND w.date_to
  ORDER BY w.id LIMIT 1
) WHERE weekly_slot_id IS NULL AND end_at - start_at BETWEEN 5400000 AND 14400000;

INSERT OR IGNORE INTO weekly_slot_groups
  SELECT DISTINCT c.weekly_slot_id, g.group_code FROM classes c JOIN class_groups g ON g.class_id = c.id
  WHERE c.weekly_slot_id IS NOT NULL;
