# FON Evidencija

MVP za studentski raspored i evidenciju prisustva. Koristi Next.js, React,
TypeScript, Tailwind CSS, Prisma ORM sa SQLite bazom i sopstveni REST API. `npm ci` generiše
Prisma klijent, a SQL migracije se primenjuju automatski pri prvom pristupu
bazi. Potreban je Node.js 24 ili noviji.

```sh
npm ci
npm run db:seed
npm run dev
```

Otvori `http://localhost:3000`. `db:seed` popunjava kompletnu demo bazu:
raspored, zaposlene sa predmetnim dodelama, studente sa upisima i grupama,
i simulaciju prisustva. Aktivira sve naloge i postavlja lozinke po ulozi:
`admin`, `moderator`, `student`. Koristiti samo za demonstraciju i testiranje.

`npm run db:classes` uvozi raspored i zaposlene sa predmetnim dodelama, bez
uvoza CSV studenata i simulacije prisustva. Novi administratorski nalog dobija
`admin / admin`, a zaposleni lozinku `moderator`. Demo student dobija aktivacioni
kod. Postojeće lozinke, sesije i evidentirana prisustva se ne menjaju;
predmetne dodele iz CSV-a se usklađuju. Ni jedna komanda ne resetuje bazu.
Zbog jednostavnih lozinki ni `db:classes` nije namenjen javnom serveru bez
naknadnog postavljanja ličnih lozinki.

Baza je u `var/evidencija.sqlite`. Za drugi lokalni primerak može
se postaviti `APP_DB`, npr. `APP_DB=var/demo.sqlite` za seed i server.
Za ponovnu aktivaciju samo jednog naloga koristi `npm run db:reactivate -- KORISNICKO_IME`.
Stara globalna opcija `--nova-aktivacija` više nije podržana u seederu.

## Prošireni test podaci i jednostavne lozinke

Obe komande (`db:classes` i `db:seed`) uvoze nastavnike iz `data/nastavnici.csv`.
Za prijavu se koristi `id_nastavnika`: ime i prezime malim latiničnim slovima
bez razmaka i crtica, pa redni broj od 1. Slova `č` i `ć` postaju `c`, `đ`
postaje `dj`, `š` postaje `s`, a `ž` postaje `z`. Na primer, dva nastavnika
po imenu Đorđe Čolić dobijaju `djordjecolic1` i `djordjecolic2`.

Pri prvom uvozu u postojeću bazu `prethodni_id` povezuje stari nalog sa novim
korisničkim imenom. Interni broj naloga i njegova istorija ostaju isti.
Za prelazak na nova imena uz očuvanje lozinki i sesija koristi `npm run db:classes`.

Obe komande uvoze dodele iz `moderatori.csv` za navedeni predmet i školsku godinu.
Predlog ovlašćenja odgovara izveštaju: docent/vanredni/redovni profesor dobija
`profesor = true`; asistenti i saradnici dobijaju `false`. Kada predlog nije
moguće odrediti, koristi se **asistent**. To je početna demo dodela po predmetu,
ne globalna uloga profesora.

```sh
APP_DB=var/test.sqlite npm run db:seed
APP_DB=var/test.sqlite npm run dev
```

Za uvoz iz konkretnog pregledanog izveštaja umesto ponovnog izvođenja predloga:

```sh
APP_DB=var/test.sqlite SEED_ASSIGNMENTS_REPORT=var/seed-reports/provera-5E4zgA/nastavnici-dodele-za-potvrdu.csv npm run db:seed
```

Čita kolonu `predlog_ovlascenja`: `profesor`, `asistent` ili prazno
(asistent). Ostale vrednosti odbija pre uvoza. Pri ponavljanju usklađuje
ovlašćenja za parove korisnik–predmet–godina iz tog izvora; dodele van izvora
ne briše i ne menja. Dodele se ne kopiraju samostalno u novu godinu.

Ovaj režim aktivira **sve postojeće naloge** i postavlja lozinke:

| Nalozi | Korisničko ime | Lozinka |
| --- | --- | --- |
| Administrator | `admin` | `admin` |
| Zaposleni, uključujući demo moderatora | `id_nastavnika` (npr. `djordjecolic1`); demo: `moderator` | `moderator` |
| Studenti koji već postoje u bazi | Broj indeksa; demo: `student` | `student` |

Lozinke se čuvaju kao bcrypt hash, ne kao običan tekst. Svako ponavljanje
`db:seed` ponovo postavlja zajedničke lozinke i odjavljuje sve sesije.
**Koristiti samo u izdvojenom test okruženju, nikako na javnom serveru.**
`db:classes` ne menja lozinke postojećih naloga.

Isti režim uvozi sve studente iz `studenti.csv` sa upisima iz
`upisani_predmeti.csv`. Za svaki predmet koji student trenutno sluša i za svaki
tip nastave (P/V) dobija jednu od grupa koje taj predmet već ima u FON
rasporedu. Godina predmeta određuje se iz `nastavni_plan.csv` i smera.
Student prvo dobija jednu grupu za svaku godinu i smer. Za godine bez modula
(`A`, `B`, `C1–C7`) to je zvanični FON raspon prezimena. Modulske grupe
(`C11–C22`, `D`) nemaju poznate članove, pa se svi studenti te godine i smera
poređaju po prezimenu i podele na jednake delove. Ta grupa važi na svakom
predmetu čiji raspored je ima. Studenti čije grupe nema na predmetu (npr.
izborni predmet sa samo nekoliko grupa) dele se po prezimenu između grupa tog
predmeta. Izvoz označava samo ISiT, pa se **prazan smer tretira kao MiO**.
Upisi kojima godina nije jednoznačna ostaju bez grupe i navode se u izveštaju
`var/seed-reports/studenti-grupe-*.csv`. Postojeća istorija i ručno promenjene
grupe se ne menjaju. Upisi iz prethodnih godina su istorija, ne potvrde prisustva.

Na kraju test seed nasumično upisuje prisustvo ili odsustvo za svaki održan čas
koji još nema status. Svaki student ima svoju sklonost dolasku, a u prve dve i
poslednje dve nedelje semestra prisustvo je veće. Predmet **Osnove kvaliteta**
dobija minimum 51% za predavanja i za vežbe; tačno 95% (zaokruženo naviše)
njegovih studenata ispunjava oba minimuma, a ostali ne ispunjavaju bar jedan.
Već upisani statusi i istorija izmena se ne menjaju.

Provera podataka ne menja bazu ni izvorne CSV fajlove:

```sh
npm run db:check-data
```

Kreira privatne CSV izveštaje u novom podfolderu `var/seed-reports/provera-*`:
`studenti-za-proveru.csv` i `nastavnici-dodele-za-potvrdu.csv`. Ranije izveštaje
ne prepisuje. Predloženo ovlašćenje je samo pomoć za
ručnu potvrdu, ne odobrena dodela. Putanje se mogu promeniti sa
`SEED_DATA_DIR` i `SEED_REPORT_DIR`.

Ponovna aktivacija jednog naloga:

```sh
APP_DB=var/test.sqlite npm run db:reactivate -- imeprezime1
APP_DB=var/test.sqlite npm run db:reactivate -- 2024/0174
```

Komanda ispisuje nov jednokratni kod, odjavljuje samo taj nalog i zahteva
postavljanje nove lozinke preko „Prvog pristupa“. Ne menja grupu, upise,
ovlašćenja ili prisustva. Pravilo najmanje 10 znakova za novu ličnu lozinku
ostaje na snazi; kratke lozinke su isključivo demo postavka.

## Pokretanje u Dockeru

**Development** deli radni folder sa kontejnerom i pokreće `npm run dev`.
Izmene u kodu se odmah učitavaju. Linux zavisnosti, generisani Prisma klijent
i `.next` imaju zasebne volumene kako se ne bi mešali sa fajlovima na hostu.

```sh
docker compose -f compose.dev.yaml up --build -d
docker compose -f compose.dev.yaml logs -f app   # Sačekaj da Next bude spreman.
docker compose -f compose.dev.yaml exec app npm run db:seed
```

Otvori `http://localhost:3000`. Ako je port zauzet, pokreni uz `DEV_PORT=3100`
ili neku drugu vrednost. Posle izmene zavisnosti ili Prisma šeme, pokreni
`docker compose -f compose.dev.yaml restart app` da se ponovi `npm ci`.

**Production** izvršava `npm run build` pri izradi slike, a zatim
`npm run start` pri pokretanju kontejnera. Za novi kod ponovi `up --build`.

```sh
docker compose -f compose.prod.yaml up --build -d
docker compose -f compose.prod.yaml run --rm --no-deps \
  -v "$PWD/data:/app/data:ro" app npm run db:seed
```

Otvori `http://localhost:3001`. Port podešavaš sa `PROD_PORT`, a adresu
slušanja na hostu sa `PROD_BIND` (podrazumevano `127.0.0.1`).

Svako okruženje ima svoj SQLite volumen. `docker compose -f compose.dev.yaml down`
ili isti poziv sa `compose.prod.yaml` gasi aplikaciju i čuva bazu.
Za korišćenje postojeće lokalne baze sa nalozima, zaustavi lokalni proces i pokreni
`FON_DEV_STORAGE=./var docker compose -f compose.dev.yaml up --build -d`.
Istu vrednost koristi i pri sledećem pokretanju. Privatni `data/` i `var/` nisu
deo Docker slike.

### Kućni server iza Nginx Proxy Managera

Isti `Dockerfile` i `compose.prod.yaml` rade lokalno i na Linux serveru. Docker
gradi sliku za arhitekturu mašine na kojoj izvršavaš build. Na Macu ne moraš
da postavljaš domen ni dodatne mreže; aplikacija je na `http://localhost:3001`.

Na kućnom serveru, u kloniranom repozitorijumu, napravi `.env`:

```dotenv
PROD_BIND=192.168.1.106
PROD_PORT=3001
APP_PUBLIC_ORIGIN=https://fon-raspored-evidencija.duckdns.org
```

Produkcijski Compose dozvoljava `http://192.168.1.106:3001` i
`https://fon-raspored-evidencija.duckdns.org`. Listu možeš promeniti preko
`APP_ALLOWED_ORIGINS` (adrese razdvojene zarezom). `APP_PUBLIC_ORIGIN` postavlja
glavnu adresu iza proxy-ja. Prijava preko HTTPS domena koristi `Secure`
kolačić; direktna LAN prijava preko HTTP-a koristi običan `HttpOnly` kolačić.
Taj `.env` ostaje na serveru i ne ulazi u Git ni Docker sliku.

```sh
docker compose -f compose.prod.yaml up --build -d
docker compose -f compose.prod.yaml run --rm --no-deps \
  -v "$PWD/data:/app/data:ro" app npm run db:classes  # samo za novu bazu
```

U NPM-u usmeri taj domen na **`http://192.168.1.106:3001`**. Za pristup samo iz
kuće ili kroz WireGuard, u Pi-hole-u dodaj lokalni zapis za domen na
`192.168.1.106`, kao za Penpot. Port `3001` je samo odredište za proxy na LAN-u.

Posle `git pull`, ponovi `docker compose -f compose.prod.yaml up --build -d`.
SQLite volumen ostaje isti. Novi server ima sopstvenu bazu; lokalni nalozi i
evidencija stižu na njega samo ako preneseš SQLite rezervnu kopiju.

## Tok za odbranu

1. **Student** otvara nedeljni raspored i profil. Na času koji je u toku skenira
   QR kod moderatora; ako nije prijavljen, posle prijave studentskim nalogom
   automatski se evidentira prisustvo. Raspored za izabrani opseg izvozi kao `.ics`, a
   pojedinačni čas može da otvori u Google Calendar-u.
2. **Administrator** bira grupu ili studenta, dodaje, pomera ili otkazuje
    budući čas. Može da promeni grupu studentu i otvori zbirnu statistiku.
    Na `/organizacija` bira predmet i školsku godinu, postavlja profesore
    i uređuje nedeljne termine. Minimum prisustva vidi, ali ne može da ga menja.
3. **Moderator** na `/moderacija` prvo vidi sve svoje časove u toku, a ispod
   filtrira predstojeće i prošle termine. Otvara konkretan čas i spisak njegovih
   studenata:
   - tokom časa prikazuje QR kod ili jednim klikom odmah evidentira prisustvo;
     tabela se osvežava posle akcije i svakih pet sekundi;
   - posle časa priprema izmene sa komentarom za svakog studenta, klikne
     „Sačuvaj“, pregleda izmene, pa ih potvrdi zajedno i vraća se na `/moderacija`;
   - pre časa ima pregled studenata i dodavanje termina u Google kalendar,
     bez mogućnosti izmene prisustva.
    U bazi ostaju ko je ručno menjao prisustvo, razlog, datum i prethodni status.
    Profesor i asistent su dodele po predmetu i školskoj godini, ne globalne
    uloge. Profesor dodatno organizuje sopstvene predmete, dodeljuje profesore
    i asistente i menja procentualne minimume za P/V.

### Organizacija i migracija

`ULOGE.md` je detaljan opis ekrana i dozvola. Dodela u tabeli `moderators`
ima ključ `(user_id, subject_id, academic_year)` i boolean `profesor`.
Semestar je na predmetu. P i V imaju po dva nastavna časa; fond se ne sabira
preko termina različitih grupa.

Nedeljni termini generišu buduće časove. Izmene čuvaju prošle i tekuće časove
i evidenciju. Preklapanje grupe ili prostorije vraća upozorenja
bez upisa, dok korisnik ne potvrdi čuvanje uprkos preklapanju.
Promena studentske grupe menja samo predmete čiji raspored ima novu grupu i samo buduće dodele.

Minimum je procenat studentovih planiranih termina za predmet, godinu i tip,
uz zaokruživanje potrebnog broja naviše. Nije procenat samo održanih časova.
Promena minimuma ne menja statuse prisustva; statistika ponovo računa vrednosti.
Prazno ili 0 znači neobavezno prisustvo.

SQL migracije se automatski izvršavaju pri pokretanju. Pre produkcijskog
pokretanja napravi rezervnu kopiju SQLite baze. Migracija stare dodele prenosi
kao asistentske; administrator potom postavlja profesore na `/organizacija`.
Migracija 014 uklanja stare minimume u broju dolazaka, fiksni fond časova
i nastavnika pojedinačnog termina. Procentualna pravila ostaju nepromenjena.
Migracija 015 prenosi postojeće dodele časovima iz podrazumevane grupe u
`enrollment_groups` po predmetu, godini i tipu nastave. Grupa na samom
prisustvu ostaje istorijski podatak i ne menja se naknadnim premeštanjem.
Nedeljni termini nemaju izbor nastavnika; evidenciju vodi ceo nastavni tim predmeta.
Kratki termini Teorije sistema više se ne uvoze; brišu se samo buduće
instance bez upisanih statusa ili istorije promena.
Nisu uvedena nova pravila za otkazane i nadoknađene časove.

### QR prijava prisustva

QR kod se generiše lokalno na serveru, bez spoljnih QR servisa. Link sadrži
nasumičan token vezan za konkretan čas. Novi kod poništava prethodni, a prijava
je moguća samo dok neotkazani čas traje, za studenta upisanog na predmet.
Student iz druge grupe upisuje se na spisak tog časa uz oznaku „Nije njegov
termin“. Njegov čas istog predmeta i tipa nastave u toj nedelji, ako još nema status,
dobija status „Prisustvovao u drugom terminu“ i računa se kao prisustvo; dolazak
se u statistici broji jednom. Takvi redovi se ne menjaju grupnom ispravkom.
Uklanjanjem dodele moderatoru prestaje da važi i njegov QR kod. Otvaranje linka
izvršava prijavu kroz autentifikovan POST zahtev; običan GET ne menja evidenciju.
Povratna putanja čuva se kroz prijavu i aktivaciju naloga. Staro dugme za
samostalnu potvrdu prisustva bez QR koda je uklonjeno i API zahteva važeći token.

Za skeniranje telefonom aplikacija mora biti dostupna preko LAN adrese ili
domena, ne preko `localhost` adrese računara. QR link koristi adresu iz
trenutnog zahteva browsera, pa prikazani kod radi kada moderator otvori sajt
preko adrese dostupne i telefonu. `APP_PUBLIC_ORIGIN` ostaje rezervna adresa
za zahteve koji nemaju `Origin` zaglavlje.
Sakrivanje prikaza ne poništava kod; novi kod ili kraj časa poništavaju prijavu.
QR link se može proslediti drugom studentu, pa sam QR nije dokaz fizičkog
prisustva u učionici.

Javni FON nedeljni raspored se nalazi u `fixtures/fon.json`, zajedno sa
rasponima grupa i javnim akademskim kalendarom. Seed iz njega stvara datirane
časove za zimu 2026/27. Svaki održan čas bez potvrde računa se kao odsustvo,
i kad je dodela nastala posle časa; posebnog statusa „Nije evidentirano“ nema.
Google integracija je jednokratni uvoz ili dodavanje pojedinačnog događaja,
bez sinhronizacije.

## OpenAPI dokumentacija

Next.js hostuje Swagger UI na **`/api/docs`**, a OpenAPI 3.1 JSON specifikaciju
na **`/api/docs/openapi.json`**. Oba URL-a su javna; dokumentacija ne otvara
pristup zaštićenim API operacijama.

Specifikacija u `lib/openapi.ts` opisuje sve poslovne API rute, ulazna polja,
odgovore, greške i prava po ulozi/predmetu/godini. CSS i JavaScript za Swagger
se serviraju lokalno, bez CDN-a ili slanja specifikacije spoljnom validatoru.

Za **Try it out** prvo se prijavi u aplikaciju na istom hostu; browser koristi
postojeći HttpOnly `fon_session` kolačić. Moguća je i prijava preko
`POST /auth/login`. Browser ne podržava ručno postavljanje Cookie zaglavlja
preko Swaggerovog Authorize prozora.
**Pozivi za izmene zaista menjaju bazu**, pa ih isprobavaj u izdvojenom test
okruženju. POST/PATCH/DELETE zahtevaju JSON telo i odgovarajući Content-Type,
uključujući `{}` za QR, odjavu i otkazivanje časa.

`npm run test:openapi` proverava ispravnost specifikacije i pokrivenost
implementiranih ruta. Posle promene API-ja ažuriraj i `lib/openapi.ts`.

## Gde je koji deo

- `app/` – javne, studentske, administratorske i moderatorske stranice.
- `app/api/` – JSON rute, uključujući registraciju aktivacionim kodom, prijavu
  i odjavu; `GET`, `POST`, `PATCH` i `DELETE`; sesija i dozvola proveravaju se na serveru.
- `prisma/schema.prisma` – Prisma modeli i relacije za postojeće SQLite tabele.
- `db/` – SQL migracije, uključujući ograničenja i pogled za dodelu časova.
- `lib/` – Prisma klijent, pravila rasporeda, datum i format kalendara.
- `components/` – zajedničke forme, dugmad, polja i prikaz termina.
- `app/globals.css` – Tailwind i zajedničke boje za svetlu i tamnu temu.

```sh
npm run check
npm run db:generate  # posle izmene Prisma šeme
npm run build
npm run test:smoke
npm run test:seed
npm run test:openapi
```

Smoke provera koristi zasebnu privremenu bazu i prethodno izgrađenu aplikaciju.
