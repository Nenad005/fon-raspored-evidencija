# FON — podaci za AI agenta, MVP evidencije prisustva

Radni paket sa zvaničnim nastavnim planovima i 29 potpuno izvezenih Outlook nastavnih grupa i sedam dodatnih Teams grupa (2024/25, 2025/26 i 2026/27). Svih 36 grupa je kompletno izvezeno. CSV koristi UTF-8 sa BOM i zarez kao separator.

## Tabele za uvoz

| Datoteka | Zapisa | Ključ / sadržaj |
|---|---:|---|
| `katedre.csv` | 19 | `sifra_katedre`, naziv |
| `predmeti.csv` | 54 | `sifra_predmeta`, naziv, katedra, nedeljni fond P/V, naziv u rasporedu, izvori |
| `studenti.csv` | 4.888 | `broj_indeksa`, ime, prezime, godina studija, smer, modul, email |
| `nastavnici.csv` | 140 | `id_nastavnika`, `prethodni_id`, ime, prezime, katedra, službeni email, zvanje |
| `upisani_predmeti.csv` | 33.032 | Student, predmet, školska godina, grupa, tip nastave |
| `moderatori.csv` | 286 | Nastavnik, predmet, školska godina, predlog dodele |
| `kalendar.csv` | 730 | Datumi, naziv, kategorija, nastava, nadoknade |
| `semestri.csv` | 4 | Početak i kraj redovne nastave za dostupne semestre |
| `nastavni_plan.csv` | 276 | Program, modul, godina, semestar, izborni/obavezni, fond, ESPB |

Uvezi katedre, predmete, studente i nastavnike pre upisanih predmeta i moderatora. Broj indeksa je tekst. Veza student–predmet je jedinstvena po školskoj godini, kao i dodela nastavnik–predmet. Šifre sa prefiksom `MVP-` stabilni su interni identifikatori. Provereni su svi strani ključevi koji imaju vrednost.

U `nastavnici.csv` i `moderatori.csv` koristi isti `id_nastavnika` za prijavu i dodele. Za novog nastavnika upiši ime i prezime malim latiničnim slovima bez dijakritika, razmaka i crtica (`đ` → `dj`) i prvi slobodan broj od 1. Već dodeljene brojeve sačuvaj i kada se promeni redosled redova. Kolona `prethodni_id` služi za povezivanje postojećih naloga i ranijih izveštaja sa novim ID-evima. Za nove naloge ostavi je praznu.

Katalog pokriva 42 predmeta prve i druge godine ISiT/MiO i 12 dodatnih predmeta iz Outlook grupa. Za više godine uključeni su i planovi za predmete koji imaju Outlook grupe. Kada se fond razlikuje po modulu, tačna vrednost je u `nastavni_plan.csv`. `fond_V` obuhvata vežbe i praktičnu nastavu, a `fond_prakticne` čuva broj praktičnih časova posebno.

## Izvorni Outlook i Teams podaci

| Datoteka | Zapisa | Sadržaj |
|---|---:|---|
| `outlook_grupe.csv` | 29 | Sve grupe povezane sa šiframa predmeta, brojevi članova i URL |
| `outlook_sve_grupe.csv` | 29 | Izvorni broj članova i URL svake grupe |
| `outlook_sva_clanstva.csv` | 26.573 | Izvorna članstva svih uloga iz svake grupe |
| `teams_grupe.csv` | 7 | Dodatne Teams grupe, šifra predmeta, broj članova i ID tima |
| `teams_clanstva.csv` | 7.905 | Izvorna članstva sedam Teams grupa |
| `neodredjeni_predmeti.csv` | 1.074 | Članstva u dve kombinovane grupe čiji konkretni predmet nije jednoznačno određen |

Članstvo u grupi je izvor za upis, uz školsku godinu. Dve kombinovane programske grupe mapirane su za generaciju 2024 prema akreditaciji; preostale veze su sačuvane u tabeli neodređenih predmeta.

## Podaci koje još treba dopuniti

- Sedam nedostajućih spiskova je dopunjeno iz Teams-a: OIKT, Elektronsko poslovanje, Menadžment, Matematika 1, Ekonomija, Engleski jezik u informatici i Cloud infrastruktura i servisi. Teams članstva su označena u `upisani_predmeti.csv`, a izvorni Outlook izvoz je očuvan.
- Potvrđene studentske email adrese, individualne grupe za P/V i moduli su prazni. Godina studija je procena na osnovu generacije upisa za 2026/27, a smer procena prema predmetima. Potvrđena godina studija pojedinca nije dobijena iz Outlooka.
- Minimalno prisustvo ostavljeno je prazno za definisanje na predmetu.
- Od 140 nastavnika, 130 ima službeni email, 125 ima utvrđenu katedru. 15 nastavnika ima praznu šifru katedre. Za dodatne predmete status i izvor katedre dati su u `predmeti.csv`. E-obrazovanje se izvodi u saradnji dve katedre; kao osnovna je navedena Katedra za elektronsko poslovanje.
- Moderatori su predlozi prema ulozi `Owner` u Outlooku ili Teams-u. Dodelu prava treba potvrditi pre aktivacije.
- Kalendar pokriva 2025/26 i 2026/27, a za 2024/25 nemamo kompletan zvanični kalendar.

## Zvanični izvori

- [Studijski program ISiT](https://oas.fon.bg.ac.rs/informacioni-sistemi-i-tehnologije/)
- [Studijski program MiO](https://oas.fon.bg.ac.rs/menadzment-i-organizacija/)
- [Katedre](https://fon.bg.ac.rs/katedre/)
- [Imenik nastavnika](https://en.fon.bg.ac.rs/teaching-staff/)
- [Kalendar 2025/26](https://oas.fon.bg.ac.rs/kalendar-2025-26/)
- [Kalendar 2026/27](https://oas.fon.bg.ac.rs/kalendar-aktivnosti/)

Direktni izvori individualnih predmeta, nastavničkih profila i Outlook grupa su navedeni po redovima u tabelama. Izvorne datoteke nalaze se u susednom direktorijumu `sources`. Paket se može ponovo generisati skriptom `merge_teams_exports.py` iz nadređenog direktorijuma; ona proverava lokalne Teams izvoze i pokreće `build_agent_package.py`.
