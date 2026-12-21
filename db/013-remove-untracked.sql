-- Every finished class without a status counts as an absence; the "not recorded" state is removed.
ALTER TABLE attendance DROP COLUMN tracked;
