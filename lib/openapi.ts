// Public API contract. Keep request fields and role descriptions aligned with app/api.
type Schema = Record<string, unknown>;
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const array = (items: Schema): Schema => ({ type: "array", items });
const object = (properties: Record<string, Schema>, required = Object.keys(properties)): Schema =>
  ({ type: "object", properties, required });
const text = (extra: Schema = {}): Schema => ({ type: "string", ...extra });
const integer = (extra: Schema = {}): Schema => ({ type: "integer", ...extra });
const boolean: Schema = { type: "boolean" };
const nullable = (schema: Schema): Schema => ({ anyOf: [schema, { type: "null" }] });
const id = integer({ minimum: 1 });
const count = integer({ minimum: 0 });
const timestamp = integer({ format: "int64", description: "Unix timestamp u milisekundama." });
const date = text({ format: "date" });
const time = text({ pattern: "^([01]\\d|2[0-3]):[0-5]\\d$", examples: ["10:15"] });
const year = text({ pattern: "^\\d{4}/\\d{2}$", examples: ["2026/27"], description: "Uzastopna školska godina, npr. 2026/27." });
const kind = text({ enum: ["P", "V"], description: "P: predavanja; V: vežbe." });
const percent = nullable(integer({ minimum: 0, maximum: 100 }));
const groups = { ...array(text({ minLength: 1, maxLength: 10 })), minItems: 1, maxItems: 65 };
const context = { subjectId: id, academicYear: year };
const person = { id, username: text(), first_name: text(), last_name: text() };
const requirement = {
  planned: count, present: count, minimum: percent, required: count,
  percentage: nullable({ type: "number", minimum: 0 }),
  meetsMinimum: nullable(boolean),
};
const query = (name: string, schema: Schema, description: string, required = false) =>
  ({ name, in: "query", required, description, schema });
const pathId = { name: "id", in: "path", required: true, description: "ID resursa.", schema: id };
const range = [
  query("from", date, "Prvi dan, uključivo. Opseg može trajati najviše 366 dana.", true),
  query("to", date, "Poslednji dan, uključivo; ne sme biti pre from.", true),
];
const subjectQuery = query("subject", id, "ID predmeta; za nastavnika samo dodeljeni predmeti.");
const yearQuery = query("academicYear", year, "Školska godina.");
const groupQuery = query("group", text(), "Kod grupe, npr. C4. Prazno znači sve grupe.");
const json = (schema: Schema) => ({ "application/json": { schema } });
const response = (schema: Schema, description = "Uspešan odgovor.") =>
  ({ description, content: json(schema) });
const body = (schema: Schema) => ({ required: true, content: json(schema) });
const errorDescriptions: Record<number, string> = {
  400: "Neispravan JSON, parametri ili vrednosti polja.",
  401: "Nedostaje važeća sesija ili podaci za prijavu nisu ispravni.",
  403: "Nedovoljna ovlašćenja, nevažeći QR token ili nedozvoljen Origin.",
  404: "Traženi resurs nije pronađen.",
  409: "Sukob sa postojećom evidencijom, terminima ili stanjem resursa.",
  415: "Za izmene je obavezan Content-Type: application/json.",
  500: "Neočekivana serverska greška.",
};
function operation(
  operationId: string, tag: string, summary: string, description: string, schema: Schema,
  options: {
    parameters?: Schema[];
    input?: Schema;
    status?: number;
    errors?: number[];
    public?: boolean;
    optionalAuth?: boolean;
    responseHeaders?: Schema;
  } = {},
) {
  const success = response(schema);
  return {
    operationId, tags: [tag], summary, description,
    ...(options.parameters ? { parameters: options.parameters } : {}),
    ...(options.input ? { requestBody: body(options.input) } : {}),
    ...(options.public ? { security: [] } : {}),
    ...(options.optionalAuth ? { security: [{}, { cookieAuth: [] }] } : {}),
    responses: {
      [options.status ?? 200]: {
        ...success,
        ...(options.responseHeaders ? { headers: options.responseHeaders } : {}),
      },
      ...Object.fromEntries(
        (options.errors ?? [400, 401, 403, 500]).map((status) =>
          [status, { $ref: `#/components/responses/Error${status}` }]),
      ),
    },
  };
}
const writeErrors = [400, 401, 403, 404, 409, 415, 500];
const sessionHeaders = {
  "Set-Cookie": {
    description: "HttpOnly fon_session; SameSite=Lax, Path=/; Secure preko HTTPS-a. Sesija traje 7 dana; odjava briše kolačić.",
    schema: text(),
  },
};
const staff = "Administrator: svi predmeti. Profesor i asistent: samo dodeljeni predmet i školska godina.";
const organizers = "Administrator ili profesor na predmetu i školskoj godini. Asistent nema pristup.";

export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "FON Evidencija API",
    version: "1.0.0",
    description: [
      "REST API za raspored, organizaciju nastave i evidenciju prisustva.",
      "**Autentifikacija:** HttpOnly kolačić `fon_session`, dobijen prijavom ili aktivacijom. U browseru se prijavi u aplikaciju; Swagger zatim koristi istu sesiju. Kolačić se ne unosi ručno u Authorize.",
      "**Ovlašćenja:** `admin`, `moderator`, `student` su globalne uloge. Profesor/asistent su dodele moderatora po predmetu i školskoj godini, ne globalne uloge.",
      "**Izmene:** šalju JSON, uključujući DELETE i operacije bez polja (telo `{}`). Ako postoji Origin, mora biti dozvoljen za ovu aplikaciju. Ne koristi se Bearer token.",
      "**Datumi:** YYYY-MM-DD; vreme HH:mm u zoni Europe/Belgrade. Vremenske oznake su Unix milisekunde. Opseg od/do je uključiv.",
      "**Prisustvo:** održan čas bez statusa računa se kao odsustvo. Minimum se računa na sve planirane termine, odvojeno za P/V, uz zaokruživanje naviše. Povezani gostujući dolazak ne broji se dva puta.",
      "**Try it out izvršava stvarne zahteve**, uključujući izmene baze i odjavu. Za isprobavanje koristi izdvojenu test bazu.",
    ].join("\n\n"),
  },
  servers: [{ url: "/api", description: "API na istom hostu kao dokumentacija." }],
  security: [{ cookieAuth: [] }],
  tags: [
    { name: "Autentifikacija", description: "Prijava, aktivacija postojećeg naloga i odjava." },
    { name: "Profil", description: "Trenutni korisnik i studentska istorija." },
    { name: "Raspored", description: "Raspored, časovi, grupe i moderatorski pregled." },
    { name: "Prisustvo", description: "Spiskovi, QR prijava i ispravke evidencije." },
    { name: "Organizacija", description: "Nastavni tim, nedeljni termini i minimumi." },
    { name: "Statistika", description: "Zbirni rezultati i nedeljni heatmap." },
    { name: "Administracija", description: "Opcije za forme i promena studentske grupe." },
    { name: "Kalendar", description: "Akademski kalendar i ručne izmene nenastavnih dana." },
  ],
  paths: {
    "/auth/login": {
      post: operation("login", "Autentifikacija", "Prijava lozinkom",
        "Postojeći, aktivirani nalog. Kreira sesiju i postavlja kolačić.", ref("Ok"),
        { input: ref("Login"), public: true, errors: [400, 401, 403, 415, 500], responseHeaders: sessionHeaders }),
    },
    "/auth/register": {
      post: operation("activateAccount", "Autentifikacija", "Aktivacija postojećeg naloga",
        "Nije slobodna registracija. password je jednokratni aktivacioni kod; newPassword je lična lozinka (10–72 znaka, najviše 72 UTF-8 bajta). Aktivirani nalog ili već iskorišćen kod vraća 409. Postavlja sesiju.", ref("Ok"),
        { input: ref("Activation"), public: true, errors: [400, 401, 403, 409, 415, 500], responseHeaders: sessionHeaders }),
    },
    "/auth/logout": {
      post: operation("logout", "Autentifikacija", "Odjava",
        "Briše trenutnu sesiju i kolačić. Dozvoljeno i bez sesije. Šalje se JSON telo {}.", ref("Ok"),
        { input: object({}), public: true, errors: [403, 415, 500], responseHeaders: sessionHeaders }),
    },
    "/me": {
      get: operation("getCurrentUser", "Profil", "Trenutni korisnik",
        "Sve uloge. Uz prisutan query parametar optional vraća null umesto 401 za neprijavljenog posetioca.",
        nullable(ref("CurrentUser")),
        { parameters: [query("optional", text(), "Važno je prisustvo parametra, ne njegova vrednost; primer /me?optional.")], optionalAuth: true }),
      patch: operation("updateEmail", "Profil", "Izmena sopstvenog e-maila",
        "Sve prijavljene uloge. Prazan string uklanja kontakt e-mail. Ne menja identitet ili ovlašćenja.", ref("User"),
        { input: object({ email: text({ maxLength: 150, description: "Važeći e-mail ili prazan string." }) }), errors: [400, 401, 403, 415, 500] }),
    },
    "/history": {
      get: operation("getStudentHistory", "Profil", "Studentska istorija predmeta",
        "Samo student, samo sopstveni upisi. Istorijski upisi bez časova nisu potvrda prisustva. Povezani gostujući dolazak se ne broji dva puta.",
        array(ref("History"))),
    },
    "/schedule": {
      get: operation("getSchedule", "Raspored", "Raspored i nenastavni dani",
        "Student dobija sopstveni raspored (ostali filteri se zanemaruju). Admin može izabrati student ili grupu/predmet. Moderator mora izabrati subject; academicYear podrazumevano određuje from. Samo dodeljeni predmet/godina.",
        object({ classes: array(ref("Class")), holidays: array(ref("Holiday")) }),
        { parameters: [...range, query("student", id, "Samo administrator: raspored konkretnog studenta."), subjectQuery, groupQuery, yearQuery], errors: [400, 401, 403, 404, 500] }),
    },
    "/moderation": {
      get: operation("getModeration", "Raspored", "Aktivni i izabrani časovi",
        `${staff} active sadrži sve tekuće neotkazane časove, nezavisno od filtera datuma i predmeta. classes poštuje period i opcioni subject; uključuje i otkazane časove.`,
        object({ active: array(ref("Class")), classes: array(ref("Class")), serverNow: timestamp }),
        { parameters: [...range, subjectQuery] }),
    },
    "/classes": {
      post: operation("createClass", "Raspored", "Zakazivanje pojedinačnog časa",
        `${organizers} Samo budući termin, 90–120 minuta, grupe iz rasporeda tog predmeta i tipa. Godina se izvodi iz datuma. Preklapanje grupe/prostorije ili nenastavni dan vraća 409.`,
        object({ id }), { input: ref("ClassInput"), status: 201, errors: writeErrors }),
    },
    "/classes/{id}": {
      get: operation("getClass", "Raspored", "Detalj časa",
        staff, object({ item: ref("Class"), serverNow: timestamp }),
        { parameters: [pathId], errors: [400, 401, 403, 404, 500] }),
      patch: operation("updateClass", "Raspored", "Izmena budućeg časa",
        `${organizers} Potrebna su sva polja, ne delimičan objekat. Ne menja održane, otkazane ili časove sa upisanom evidencijom. Proverava i izvorni i ciljni predmet/godinu.`,
        object({ id }), { parameters: [pathId], input: ref("ClassInput"), errors: writeErrors }),
      delete: operation("cancelClass", "Raspored", "Otkazivanje budućeg časa",
        "Samo administrator. Označava budući neotkazani čas kao otkazan; ne briše red. Šalje se {}.",
        ref("Ok"), { parameters: [pathId], input: object({}), errors: [400, 401, 403, 409, 415, 500] }),
    },
    "/classes/groups": {
      get: operation("getSubjectGroups", "Raspored", "Dozvoljene grupe predmeta",
        `${organizers} Kataloške i već dodeljene grupe po tipu nastave, ne proizvoljan spisak svih grupa.`,
        object({ groups: array(ref("SubjectGroup")) }),
        { parameters: [
          query("subject", id, "ID predmeta.", true),
          query("academicYear", year, "Školska godina.", true),
        ], errors: [400, 401, 403, 404, 500] }),
    },
    "/classes/{id}/attendance": {
      get: operation("getClassAttendance", "Prisustvo", "Spisak studenata i statusa časa",
        `${staff} Vraća istorijsku grupu, oznake gostujućeg/povezanog dolaska i poslednji razlog izmene.`,
        array(ref("Attendance")), { parameters: [pathId], errors: [400, 401, 403, 404, 500] }),
      post: operation("checkIn", "Prisustvo", "Evidentiranje tokom časa",
        "Samo dok neotkazani čas traje. Student šalje token iz aktuelnog QR koda; admin/nastavnik šalje studentId. Ta dva oblika se ne mešaju. Student mora biti upisan na predmet. Dolazak u drugi termin povezuje se sa sopstvenim praznim terminom iste nedelje i tipa. Ponovljena potvrda prisustva je idempotentna.",
        object({ status: text({ const: "present" }), guest: boolean }, ["status"]),
        { parameters: [pathId], input: ref("CheckIn"), errors: writeErrors }),
      patch: operation("correctAttendance", "Prisustvo", "Grupna ispravka završenog časa",
        `${staff} Sve izmene su jedna transakcija. Obavezan komentar. previous je status sa poslednjeg čitanja; promenjena evidencija vraća 409. Povezani dolasci u drugi termin se ne menjaju ovim pozivom.`,
        ref("Ok"), { parameters: [pathId], input: ref("AttendanceChanges"), errors: writeErrors }),
    },
    "/classes/{id}/qr": {
      post: operation("createClassQr", "Prisustvo", "Novi QR kod za aktivni čas",
        `${staff} Važi samo do kraja neotkazanog časa. Novi token poništava prethodni. image je PNG data URL; url vodi na studentsku stranicu prijave. Šalje se {}.`,
        object({ url: text({ format: "uri" }), image: text({ description: "data:image/png;base64,..." }), expiresAt: timestamp }),
        { parameters: [pathId], input: object({}), errors: writeErrors }),
    },
    "/organization": {
      get: operation("getOrganization", "Organizacija", "Predmeti i organizacija izabranog predmeta",
        `${organizers} Bez subject vraća samo subjects, academicYear i admin. Sa subject dodaje predmet, tim, dostupne nastavnike/grupe, pravila, termine i period. academicYear podrazumevano tekuća godina.`,
        ref("Organization"), { parameters: [yearQuery, subjectQuery], errors: [400, 401, 403, 404, 500] }),
    },
    "/organization/team": {
      post: operation("assignTeacher", "Organizacija", "Dodavanje ili promena predmetne dodele",
        `${organizers} Administrator može postaviti samo profesor=true. Profesor može dodavati profesore i asistente. Ciljni korisnik mora imati globalnu ulogu moderator.`,
        ref("Ok"), { input: object({ ...context, userId: id, profesor: boolean }), errors: writeErrors }),
      delete: operation("removeTeacher", "Organizacija", "Uklanjanje predmetne dodele",
        `${organizers} Uklanja samo konkretan par nastavnik–predmet–godina. QR kodovi uklonjenog nastavnika više ne mogu potvrđivati prisustvo.`,
        ref("Ok"), { input: object({ ...context, userId: id }), errors: [400, 401, 403, 415, 500] }),
    },
    "/organization/rules": {
      patch: operation("updateAttendanceRules", "Organizacija", "Izmena minimuma prisustva",
        "Samo profesor na predmetu i godini. Administrator i asistent nemaju pravo izmene. Null ili 0 znači neobavezno. Menja obračun statistike, ne postojeće statuse prisustva.",
        ref("Ok"), { input: object({ ...context, minimumP: percent, minimumV: percent }), errors: [400, 401, 403, 404, 415, 500] }),
    },
    "/organization/slots": {
      post: operation("saveWeeklySlot", "Organizacija", "Dodavanje ili izmena nedeljnog termina",
        `${organizers} Opcioni id bira izmenu. Generiše samo buduće instance, u nastavnom periodu. Prošle instance i istorija ostaju. Preklapanje vraća HTTP 200 sa saved=false i warnings; za izričitu potvrdu ponovi sa confirmConflicts=true.`,
        ref("SlotResult"), { input: ref("SlotInput"), errors: writeErrors }),
      delete: operation("removeWeeklySlot", "Organizacija", "Uklanjanje budućih instanci nedeljnog termina",
        `${organizers} Deaktivira nedeljni termin i uklanja samo buduće instance bez evidencije. Istorija ostaje; buduća upisana evidencija blokira akciju sa 409.`,
        ref("Ok"), { input: object({ ...context, id }), errors: writeErrors }),
    },
    "/statistics": {
      get: operation("getStatistics", "Statistika", "Statistika po predmetu, godini i tipu",
        `${staff} Održano/prisustva/odsustva odnose se na izabrani period. students i minimumi odnose se na sve planirane termine godine. Predmet/tip se vraća samo ako ima termin u izabranom periodu. Povezani gostujući dolazak se izostavlja.`,
        array(ref("Statistics")), { parameters: [...range, subjectQuery, yearQuery, groupQuery] }),
    },
    "/statistics/student": {
      get: operation("getAttendanceHeatmap", "Statistika", "Nedeljni podaci o prisustvu",
        `${staff} studentId je opcioni: bez njega vraća sve studente predmeta za modal. Obuhvata ceo semestar, uključujući buduće i vanredno pomerene termine; filter grupe se poštuje. Otkazani časovi i povezani gostujući duplikati su izostavljeni. weeks su ponedeljci. status=null na završenom času znači odsustvo, ne na budućem.`,
        ref("Heatmap"), { parameters: [
          query("subjectId", id, "ID predmeta.", true),
          query("academicYear", year, "Školska godina.", true),
          query("studentId", id, "Opcioni ID jednog studenta."), groupQuery,
        ], errors: [400, 401, 403, 404, 500] }),
    },
    "/admin/options": {
      get: operation("getAdminOptions", "Administracija", "Opcije za forme i filtere",
        "Admin bez filters dobija sve grupe, predmete i studentski imenik sa grupama. Moderator bez filters dobija samo dodeljene predmete. Sa filters obe uloge dobijaju subjects i dozvoljene groups (bez studentskog imenika).",
        ref("AdminOptions"), { parameters: [query("filters", text(), "Prisustvo parametra bira sažet odgovor, npr. /admin/options?filters.")] }),
    },
    "/admin/students/{id}/group": {
      patch: operation("changeStudentGroup", "Administracija", "Promena grupe studenta",
        "Samo administrator. Grupa mora biti sa istog smera i postojati na bar jednom studentovom predmetu izabrane godine. Menja samo buduće dodele odgovarajućih predmeta/tipova. Istorija ostaje nepromenjena; buduća evidencija blokira promenu. Godina podrazumevano tekuća.",
        ref("Ok"), { parameters: [pathId], input: object({
          group: text({ minLength: 1, maxLength: 10 }), academicYear: year,
        }, ["group"]), errors: writeErrors }),
    },
    "/calendar": {
      get: operation("getCalendar", "Kalendar", "Akademski kalendar godine",
        "Sve prijavljene uloge. Kombinuje javni FON kalendar i ručno unete nenastavne dane. editable označava red koji postoji u tabeli ručnih izmena, ne ovlašćenje trenutnog korisnika.",
        array(ref("ActivityDay")), { parameters: [query("year", text({ pattern: "^\\d{4}$", examples: ["2026"] }), "Kalendarska godina.", true)] }),
      post: operation("saveNonTeachingDay", "Kalendar", "Dodavanje ili izmena nenastavnog dana",
        "Samo administrator. Upsert po datumu. Ne dozvoljava upis ako za datum postoji neotkazani čas (409).",
        ref("Ok"), { input: ref("Holiday"), errors: [400, 401, 403, 409, 415, 500] }),
      delete: operation("removeNonTeachingDay", "Kalendar", "Uklanjanje ručno unetog nenastavnog dana",
        "Samo administrator. Uklanja zapis iz baze, ne iz javnog izvornog kalendara.",
        ref("Ok"), { input: object({ date }), errors: [400, 401, 403, 415, 500] }),
    },
  },
  components: {
    securitySchemes: {
      cookieAuth: {
        type: "apiKey", in: "cookie", name: "fon_session",
        description: "Sesijski HttpOnly kolačić; postavljaju ga /auth/login i /auth/register. Prijavi se u aplikaciju na istom hostu.",
      },
    },
    responses: Object.fromEntries(Object.entries(errorDescriptions).map(([status, description]) =>
      [`Error${status}`, response(ref("Error"), description)])),
    schemas: {
      Error: object({ error: text() }),
      Ok: object({ ok: { type: "boolean", const: true } }),
      Login: object({
        username: text({ minLength: 1, maxLength: 80 }),
        password: text({ minLength: 1, maxLength: 72, format: "password", writeOnly: true }),
      }),
      Activation: object({
        username: text({ minLength: 1, maxLength: 80 }),
        password: text({ minLength: 1, maxLength: 72, format: "password", writeOnly: true, description: "Jednokratni aktivacioni kod." }),
        newPassword: text({ minLength: 10, maxLength: 72, format: "password", writeOnly: true }),
      }),
      Person: object(person),
      User: object({
        ...person, email: text(), role: text({ enum: ["admin", "moderator", "student"] }),
        department: nullable(text()), program: nullable(text()),
      }, [...Object.keys(person), "email", "role", "department"]),
      CurrentUser: {
        allOf: [ref("User"), object({
          groups: array(object({ academic_year: year, group_code: text() })),
          can_organize: boolean,
        })],
      },
      Subject: object({ id, name: text(), department: nullable(text()), semester: text({ enum: ["zimski", "letnji"] }) }),
      SubjectOption: object({ id, name: text() }),
      Group: object({ code: text(), year: integer({ minimum: 1, maximum: 4 }), program: text(), module: nullable(text()) }),
      SubjectGroup: { allOf: [ref("Group"), object({ kinds: array(kind) })] },
      Rule: object({ subject_id: id, academic_year: year, minimum_percent_p: percent, minimum_percent_v: percent }),
      Period: object({ academic_year: year, semester: text(), date_from: date, date_to: date }),
      Requirement: object(requirement),
      Holiday: object({ date, name: text({ minLength: 1, maxLength: 150 }) }),
      ActivityDay: object({
        date, name: text(), editable: boolean,
        activity: text({ enum: ["teaching", "exam", "midterm", "break", "quiet", "unknown"] }),
      }),
      Class: object({
        id, subject: text(), subject_id: id, kind, date, start_at: timestamp, end_at: timestamp,
        room: text(), cancelled: integer({ enum: [0, 1] }),
        groups: text({ description: "Kodovi grupa spojeni zarezima." }),
        status: text({ enum: ["scheduled", "present", "absent", "elsewhere", "cancelled"] }),
        guest: boolean,
      }, ["id", "subject", "subject_id", "kind", "date", "start_at", "end_at", "room", "cancelled", "groups"]),
      ClassInput: object({
        subjectId: id, groups, kind, date, start: time, end: time,
        room: text({ minLength: 1, maxLength: 100 }),
      }),
      Attendance: object({
        ...person, group_code: nullable(text()), guest: boolean, linked: boolean,
        status: text({ enum: ["scheduled", "present", "absent", "elsewhere", "cancelled"] }),
        last_reason: nullable(text()),
      }),
      CheckIn: {
        oneOf: [
          { ...object({ token: text({ pattern: "^[A-Za-z0-9_-]{43}$" }) }), additionalProperties: false },
          { ...object({ studentId: id }), additionalProperties: false },
        ],
      },
      AttendanceChanges: object({
        changes: {
          ...array(object({
            studentId: id, status: text({ enum: ["present", "absent"] }),
            previous: text({ enum: ["present", "absent"] }),
            reason: text({ minLength: 1, maxLength: 300 }),
          })),
          minItems: 1, maxItems: 2000, description: "Svaki studentId se sme pojaviti samo jednom.",
        },
      }),
      SlotInput: object({
        ...context, id, kind, weekday: integer({ minimum: 1, maximum: 7, description: "1 ponedeljak, 7 nedelja." }),
        start: time, duration: integer({ minimum: 90, maximum: 120 }), groups,
        room: text({ minLength: 1, maxLength: 100 }), from: date, to: date,
        confirmConflicts: { type: "boolean", default: false },
      }, ["subjectId", "academicYear", "kind", "weekday", "start", "duration", "groups", "room", "from", "to"]),
      SlotResult: {
        oneOf: [
          object({ saved: { type: "boolean", const: false }, warnings: array(text()) }),
          object({ saved: { type: "boolean", const: true }, id, warnings: array(text()), instances: count }),
        ],
      },
      Slot: object({
        id, subject_id: id, academic_year: year, kind, weekday: integer(),
        start_time: time, duration: integer(), room: text(), date_from: date, date_to: date,
        active: integer({ enum: [0, 1] }), groups: array(object({ slot_id: id, group_code: text() })),
      }),
      Organization: object({
        subjects: array(ref("Subject")), academicYear: year, admin: boolean,
        subject: ref("Subject"),
        team: array(object({ user_id: id, subject_id: id, academic_year: year, profesor: boolean, user: ref("Person") })),
        teachers: array(ref("Person")), groups: array(ref("SubjectGroup")),
        rule: nullable(ref("Rule")), slots: array(ref("Slot")), period: nullable(ref("Period")),
      }, ["subjects", "academicYear", "admin"]),
      StudentStatistics: object({
        ...person, ...requirement,
      }),
      Statistics: object({
        name: text(), subject_id: id, academic_year: year, kind, classes: count, present: count,
        absent: count, minimum_percent: percent, planned: count, required: count,
        meeting_minimum: count, students: array(ref("StudentStatistics")),
      }),
      Heatmap: object({
        weeks: array(date), serverNow: timestamp,
        classes: array(object({
          student_id: id, id, kind, date, start_at: timestamp, end_at: timestamp,
          room: text(), group: nullable(text()), status: nullable(text({ enum: ["present", "absent"] })),
          elsewhere: boolean,
        })),
      }),
      History: object({
        academic_year: year, source: text(), name: text(),
        minimum_percent_p: percent, minimum_percent_v: percent,
        present_p: count, present_v: count, planned_p: count, planned_v: count,
        absences: count, scheduled: count, lectures: ref("Requirement"), exercises: ref("Requirement"),
      }),
      AdminOptions: object({
        subjects: array(ref("SubjectOption")),
        groups: array(object({ code: text() })),
        students: array(object({
          ...person, program: nullable(text()),
          groups: array(object({ academic_year: year, group_code: text() })),
        })),
      }, ["subjects"]),
    },
  },
};
