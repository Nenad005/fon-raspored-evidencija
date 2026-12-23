# Korisničke uloge i korisničko iskustvo

Ovaj dokument opisuje implementirani tok, uključujući organizaciju predmeta,
godišnje dodele profesora/asistenata i QR prijavu prisustva.

## 1. Nalozi i ovlašćenja

Globalne uloge naloga ostaju `student`, `moderator` i `admin`.
Profesor i asistent nisu nove globalne uloge.

Tabela `moderators` čuva korisnika, predmet, školsku godinu i boolean `profesor`:

- `true`: profesor na tom predmetu i u toj školskoj godini;
- `false`: asistent na tom predmetu i u toj školskoj godini.

Isti korisnik može biti profesor na jednom i asistent na drugom predmetu.
Semestar (`zimski`/`letnji`) čuva se na predmetu; ne duplira se u dodeli.
Pravila prisustva vezana su za predmet i školsku godinu.

| Mogućnost | Administrator | Profesor na predmetu | Asistent na predmetu |
| --- | --- | --- | --- |
| Početni ekran | `/admin` | `/moderacija` | `/moderacija` |
| `/organizacija` | Svi predmeti | Samo svoje profesorske dodele i godine | Nema pristup |
| Dodavanje nastavnika | Dodeljuje profesora | Dodeljuje profesora ili asistenta | Ne |
| Uklanjanje nastavnika | Da | Na svom predmetu i godini | Ne |
| Termini i pripadajuće grupe | Da | Na svom predmetu i godini | Ne |
| Izmena minimuma | Ne, samo pregled | Na svom predmetu i godini | Ne |
| Evidencija i statistika | Svi predmeti | Dodeljeni predmeti i godine | Dodeljeni predmeti i godine |
| Promena grupe studenta | Da | Ne | Ne |
| Izmena akademskog kalendara | Da | Ne | Ne |

Dozvole se proveravaju na serveru. Stare API adrese za dodelu nastavnika i
pravila koriste iste nove provere, pa ne predstavljaju zaobilazni put.

## 2. Zajednički tok

- Neprijavljeni posetilac otvara početnu stranicu, prijavu ili aktivaciju.
- Aktivacija zahteva prethodno pripremljen nalog i jednokratni kod; nije slobodna registracija.
- Posle prijave korisnik dolazi na početni ekran svoje globalne uloge.
- Ako je došao QR linkom, povratak na taj link čuva se kroz prijavu i aktivaciju.
- Svi prijavljeni korisnici mogu pregledati akademski kalendar, promeniti temu,
  odjaviti se i otvoriti `/profil` radi izmene sopstvenog kontakt e-maila.
- Link „Profil“ u navigaciji prikazuje se studentu. Istorija prisustva je studentska.

**Izuzetak za izdvojeno test okruženje:** `npm run db:seed` aktivira sve
postojeće naloge sa zajedničkim lozinkama po ulozi (`admin`, `moderator`,
`student`) i uvozi nastavničke naloge i predložena predmetna ovlašćenja iz
lokalnog CSV-a. Neodređen predlog tretira kao asistenta. Dodela je ograničena
na predmet i godinu iz izvora; `SEED_ASSIGNMENTS_REPORT` omogućava korišćenje
pregledanog izveštaja. Uvozi i sve studente sa upisima; za svaki predmet i tip
nastave student dobija FON grupu iz rasporeda tog predmeta: jednu grupu po
godini (zvanični raspon prezimena, a za modulske godine ravnomernu podelu po
prezimenu), koja se koristi na svim predmetima te godine koji je imaju. Prazan smer u
CSV-u znači MiO. Ovaj režim nije za javni server.
`npm run db:reactivate -- KORISNICKO_IME` vraća samo izabrani nalog na prvi
pristup i odjavljuje samo njegove sesije.

## 3. Student

### Raspored — `/raspored`

Student pregleda svoje dodeljene časove po nedelji i danu, sa predmetom,
tipom, vremenom, prostorijom, grupama i statusom.
Može dodati pojedinačan neotkazani čas u Google kalendar ili izvesti raspored
kao `.ics`. To nije automatska dvosmerna sinhronizacija.

Nema dugmeta za potvrdu prisustva bez QR linka.

### QR prijava

1. Student skenira kod prikazan na času.
2. Ako nije prijavljen, prvo se prijavljuje ili aktivira nalog.
3. Otvara se prvobitni QR link i automatski šalje autentifikovan POST zahtev.
4. Uspešan upis prikazuje potvrdu i link ka rasporedu.

Prijava zahteva studentski nalog, važeći kod, upis na predmet i čas koji je u
toku. Student iz druge grupe dobija oznaku „Nije njegov termin“, a njegov termin
iste nedelje „Prisustvovao u drugom terminu“. Pogrešan nalog može se zameniti; neuspešan zahtev može se
ponoviti. Ponovljena uspešna prijava ne stvara duplu evidenciju.

### Profil — `/profil`

Student vidi svoje podatke, grupu, upise i istoriju po školskoj godini.
Za P i V vidi broj prisustava u odnosu na planirane dodeljene termine,
procenat, minimum i potreban broj prisustava.

Primer: 13 planiranih vežbi i minimum 70% zahtevaju **10 prisustava**.
Prazan minimum ili 0 znači da prisustvo nije obavezno.
Održan čas bez upisanog prisustva računa se kao odsustvo.

Student ne menja grupe, raspored, dodele nastavnika, pravila ili evidenciju.

## 4. Nastavnici: zajednički moderatorski dashboard

Profesor i asistent koriste `/moderacija`.
Prvo vide sve svoje aktivne časove, nezavisno od filtera.
Ispod biraju predmet i period i pregledaju predstojeće ili prošle termine.
Dostupni su samo časovi predmeta i godina za koje imaju dodelu.

### Aktivan čas — `/moderacija/[id]`

- Vide podatke termina i studente dodeljene baš tom času.
- Prikazuju QR kod ili generišu novi kod.
- Klikom na „Prisutan“ odmah evidentiraju studenta.
- Tabela se osvežava posle akcije i svakih pet sekundi.

### Završen čas

1. Pripreme izmene statusa „Prisutan“/„Odsutan“.
2. Za svaku izmenu unose obavezan komentar.
3. „Sačuvaj“ otvara pregled prethodnih i novih statusa i komentara.
4. Mogu se vratiti na uređivanje ili odbaciti izmene.
5. „Potvrdi i sačuvaj“ čuva ceo paket i vraća na `/moderacija`.

Upis je transakcijski. Ako se neki status u međuvremenu promenio, nijedna
izmena tog zahteva ne čuva se. Svaka ručna promena ostavlja audit zapis.

### Budući ili otkazani čas

Budući čas omogućava pregled spiska i dodavanje u Google kalendar,
ali ne evidentiranje pre početka. Otkazani čas je samo za pregled.
Stanje i dozvole proveravaju se ponovo na serveru pri svakoj akciji.

### Razlika profesora i asistenta

- Profesor u navigaciji ima „Organizacija“, ako ima barem jednu profesorsku dodelu.
- Asistent nema taj link, stranica ga preusmerava na dashboard, a organizacioni API vraća 403.
- Profesor koji je na drugom predmetu asistent nema organizaciona prava na tom drugom predmetu.
- Obe vrste nastavnika imaju statistiku isključivo dodeljenih predmeta i godina.

## 5. Organizacija nastave — `/organizacija`

### 5.1. Izbor predmeta

Prvo se bira školska godina (`2026/27`) i predmet.
Administrator vidi sve predmete. Profesor vidi samo predmete sa profesorskom
dodelom u toj godini. Prikazuje se semestar predmeta.

### 5.2. Nastavni tim

Prikazuju se članovi tima sa oznakama „Profesor“ i „Asistent“.
Administrator bira postojeći nastavnički nalog i dodeljuje profesora.
Profesor može dodavati druge profesore i asistente ili uklanjati dodele.
Forma ne kreira nove naloge. Dodela nije ograničena starim uslovom iste katedre.

### 5.3. Fond i tipovi nastave

Fond je isti za sve predmete i ne menja se ručno:

- P: dva nastavna časa nedeljno;
- V: dva nastavna časa nedeljno.

Jedan blok obuhvata 90 minuta nastave, uz moguće pauze; podrazumevano
ukupno trajanje termina je 105 minuta, a dozvoljeno 90–120 minuta.
Više termina istog tipa za različite grupe ne povećava fond predmeta.
Ne postoje auditorne i laboratorijske vežbe kao odvojeni tipovi.

### 5.4. Termini po grupama

Prikazuju se nedeljni termini, sa tipom, danom, početkom, trajanjem,
grupama, prostorijom i datumskim opsegom.

Za novi termin ili izmenu profesor/administrator bira:

1. P ili V;
2. dan u nedelji, početak i trajanje;
3. jednu ili više grupa dodeljenih predmetu i izabranom tipu nastave;
4. prostoriju;
5. početni i završni datum važenja.

Nastavnik se ne bira po terminu; evidenciju vodi ceo nastavni tim predmeta.

Za poznate semestre datumi su ograničeni nastavnim periodom iz baze.
Za novu godinu bez unetog kalendara period se unosi izričito, unutar školske godine.

Grupe se biraju kućicama, običnim klikom, uz stalno vidljiv spisak izabranih grupa.
Ponuda koristi izvorni raspored predmeta i eksplicitne dodele P/V iz baze za
izabranu godinu, ne sve fakultetske grupe. Bez tih podataka nema proizvoljnog
izbora. Iste provere važe na serveru i za pojedinačne i za nedeljne termine.

Server proverava preklapanja **grupe i prostorije**.
Ako ih ima, vraća upozorenja bez upisa. Tek ponovni, izričiti klik
„Potvrdi uprkos preklapanjima“ dozvoljava čuvanje.

Čuvanje stvara buduće datirane časove i njihove studentske dodele.
Izmena ili uklanjanje menja samo buduće instance; održani i tekući časovi,
statusi i audit istorija ostaju sačuvani.
Ako budući čas već ima upisanu evidenciju, operacija se odbija.

### 5.5. Minimum prisustva

Samo profesor uređuje procentualni minimum P i V za izabranu godinu.
Administrator vidi vrednosti bez mogućnosti izmene.

Obračun se radi po studentu, iz njegovih planiranih dodeljenih termina
cele školske godine i konkretnog tipa nastave, ne iz termina svih grupa zajedno.
Potreban broj prisustava zaokružuje se naviše.
Promena pravila ne menja statuse i odmah važi za naredni obračun.
Otvorene stranice statistike i studentske istorije osvežavaju podatke svakih pet sekundi.

## 6. Administrator

### `/admin`

Administrator zadržava:

- promenu grupe postojećeg studenta, samo na predmetima čiji raspored ima novu grupu;
- nedeljni raspored po grupi ili studentu;
- zakazivanje, izmenu i otkazivanje pojedinačnih budućih časova;
- pregled evidencije i link „Vodi evidenciju“ ka zajedničkom detalju časa;
- link ka `/organizacija`.

Dodela nastavnika i minimumi više nisu forme na `/admin`.
Administrator može voditi evidenciju svih časova, uključujući QR i ručne
upise/ispravke, ali ne može menjati minimum prisustva.

### `/statistika`

Administrator ima statistiku svih predmeta. Nastavnici imaju isti ekran,
ali server ograničava podatke na njihove dodele i godine.

Filteri su period, grupa, predmet i opciono školska godina.
Održano, prisustva i odsustva odnose se na period.
Minimum i broj potrebnih prisustava računaju se za celu školsku godinu.
Uz zbirne podatke postoji pregled ispunjenosti minimuma po studentu.
Klik na „Po studentu“ otvara veliki modal sa tabelom studenata predmeta.
Tabela ima četiri kolone: student, indeks, kompaktni heatmap i status.
Redovi nisu obojeni. Status je badge: zelen „Ispunjeno“ za oba minimuma,
crvenkast „Nije ispunjeno“ za nijedan, žut „Delimično“ za jedan, a neutralan
„Nema plana“ kada nedostaje plan za P ili V. Detalj o ispunjenosti P/V vidi se
prelaskom preko statusa.
Heatmap je odmah vidljiv u svakom redu: dva reda (P i V), sa kolonama po
kalendarskim nedeljama semestra, a ne fiksno 13 kolona.
Zeleno je prisustvo, crveno odsustvo; budući i tekući časovi imaju posebne
oznake, a nedelja bez termina crticu. Više časova u istoj nedelji prikazuje se
zasebno. Klik na polje daje datum, vreme, prostoriju, grupu i link ka evidenciji
časa. Prikaz obuhvata ceo semestar i poštuje filter grupe; otkazani časovi i
duplo brojanje dolaska u drugi termin se izostavljaju, kao u statistici.
Podaci se učitavaju jednim zahtevom po otvaranju modala, uz serversku proveru
dodele nastavnika za predmet i školsku godinu. Dostupni su pretraga po imenu
ili indeksu i prikaz po 50 studenata na stranici.
Procenat prisustva u periodu prikazuje se odvojeno od
studentskog procenta u odnosu na planirane termine.

### `/kalendar`

Administrator zadržava pregled akademskog kalendara i dodavanje, izmenu
ili uklanjanje ručno definisanih nenastavnih dana, uz postojeće provere.

Nema novog interfejsa za kreiranje/brisanje naloga ili menjanje tuđih lozinki.

## 7. Istorija i migracija

- Stare dodele prenose se po poznatim školskim godinama, kao asistentske.
  Administrator izričito postavlja profesora; migracija ne dodeljuje viša prava.
- Stari minimumi bili su broj prisustava. Ostaju sačuvani u starim kolonama,
  bez nagađanja procenta; nova procentualna pravila su odvojena i početno neobavezna.
- Promena grupe ponovo dodeljuje samo buduće časove.
  Prethodni status, grupa zabeležena uz prisustvo i audit zapisi ostaju netaknuti.
- Nova školska godina zahteva svoje dodele, termine i pravila.
- Kratki termini Teorije sistema ne uvoze se ponovo. Migracija uklanja samo
  njihove buduće instance bez upisanih statusa ili audit istorije.
- Semestar postojećeg zimskog rasporeda ostaje zimski; ostali jednoznačno
  letnji kataloški predmeti mapirani su iz nastavnog plana.

Nije uvedena nova logika za otkazane ili nadoknađene časove; ostaje
postojeće ponašanje njihovog izostavljanja iz obračuna gde je već postojalo.

## 8. QR pravila i ograničenja

- Kod generiše administrator ili nastavnik sa dodelom za predmet i godinu časa.
- Novi kod poništava prethodni; sakrivanje slike ne poništava link.
- Prijava je dozvoljena od početka časa do trenutka završetka, bez uključivanja kraja.
- Ukidanje dodele kreatoru nastavniku čini njegov kod nevažećim.
- Studentski nalog mora biti upisan na predmet časa; prijava van svog termina se označava.
- GET ne menja evidenciju; otvorena stranica šalje autentifikovani POST.
- Telefon mora moći pristupiti adresi aplikacije; računarov `localhost` nije dovoljan.
- Link se može proslediti drugom upisanom studentu. QR zato nije dokaz
  fizičkog prisustva; nema provere lokacije, mreže ili automatskog rotiranja koda.
