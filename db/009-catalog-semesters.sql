-- Explicit summer-only catalogue subjects not in the imported winter timetable.
UPDATE subjects SET semester = 'letnji' WHERE name IN (
  'Baze podataka', 'Cloud infrastruktura i servisi', 'Ekonomika poslovanja i planiranje',
  'Engleski jezik u menadžmentu 1', 'Finansijski menadžment i računovodstvo',
  'Francuski jezik u menadžmentu 1', 'Interakcija čovek-računar', 'Inženjering procesa',
  'Jezici i okruženja za razvoj IS', 'Klijentske veb tehnologije i skriptni jezici',
  'Matematika 2', 'Menadžment tehnologije i razvoja', 'Osnove operacionog menadžmenta',
  'Principi programiranja', 'Programiranje 2', 'Programski jezici za analitiku', 'Psihologija',
  'Sociologija', 'Standardizacija', 'Statistika', 'Strukture podataka i algoritmi',
  'Uvod u informacione sisteme', 'Uvod u poslovnu analitiku', 'Operaciona istraživanja 2',
  'Programski jezici', 'Serverske veb tehnologije'
);
