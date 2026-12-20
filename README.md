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

Otvori `http://localhost:3000`. Komanda za seed prvi put ispisuje jednokratne
kodove za naloge `admin`, `moderator` i `student`. Na stranici **Prvi pristup**
korisnik upisuje kod i bira lozinku; posle toga se prijavljuje lozinkom.
Baza je u `var/evidencija.sqlite`. Ponovljeni seed ne menja lozinke, dodele,
izmenjene časove ili evidentirana prisustva. Za drugi lokalni primerak može
se postaviti `APP_DB`, npr. `APP_DB=var/demo.sqlite` za seed i server.
`npm run db:seed -- --nova-aktivacija` izdaje nove kodove samo za tri demo naloga.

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
docker compose -f compose.prod.yaml exec app npm run db:seed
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
docker compose -f compose.prod.yaml exec app npm run db:seed  # samo za novu bazu
```

U NPM-u usmeri taj domen na **`http://192.168.1.106:3001`**. Za pristup samo iz
kuće ili kroz WireGuard, u Pi-hole-u dodaj lokalni zapis za domen na
`192.168.1.106`, kao za Penpot. Port `3001` je samo odredište za proxy na LAN-u.

Posle `git pull`, ponovi `docker compose -f compose.prod.yaml up --build -d`.
SQLite volumen ostaje isti. Novi server ima sopstvenu bazu; lokalni nalozi i
evidencija stižu na njega samo ako preneseš SQLite rezervnu kopiju.

## Lokalni uvoz stvarnog studentskog naloga

Neobavezni `data/` sadrži privatne izvoze i ne ulazi u Git. Ako su dostupni
`studenti.csv`, `predmeti.csv` i `upisani_predmeti.csv`, nakon seed-a pokreni:

```sh
npm run db:student -- BROJ_INDEKSA
```

Uvoz izračuna grupu iz javnih FON raspona, pripremi nalog i prikaže jednokratni
kod. Komanda sa `--nova-aktivacija` izdaje novi kod i odjavljuje prethodne
sesije. Ponovni uvoz bez tog argumenta čuva postojeću prijavu i grupu.
Članstva iz prethodnih godina su istorija upisa, ne potvrde prisustva.

## Tok za odbranu

1. **Student** otvara nedeljni raspored i profil. Na času koji je u toku može
   da potvrdi prisustvo. Raspored za izabrani opseg izvozi kao `.ics`, a
   pojedinačni čas može da otvori u Google Calendar-u.
2. **Administrator** bira grupu ili studenta, dodaje, pomera ili otkazuje
   budući čas. Može da promeni grupu studentu, dodeli moderatora sa iste
   katedre, postavi minimum po predmetu i otvori zbirnu statistiku.
3. **Moderator** bira dodeljeni predmet i održani čas. Sa razlogom ispravlja
   status studenta. U bazi ostaju ko je menjao, razlog, datum i prethodni status.

Javni FON nedeljni raspored se nalazi u `fixtures/fon.json`, zajedno sa
rasponima grupa i javnim akademskim kalendarom. Seed iz njega stvara datirane
časove za zimu 2026/27. Časovi koji su već započeli pre dodele vode se kao
„Nije evidentirano“ dok se status ne upiše; nove dodele se prate i posle
završetka časa bez potvrde računaju se kao odsustvo. Google integracija je
jednokratni uvoz ili dodavanje pojedinačnog događaja, bez sinhronizacije.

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
```

Smoke provera koristi zasebnu privremenu bazu i prethodno izgrađenu aplikaciju.
