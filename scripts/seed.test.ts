import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { compareSync } from "bcryptjs";
import { parse } from "csv-parse/sync";

test(
  "demo seed, predmetne uloge, podrazumevani asistent i aktivacija jednog naloga",
  { timeout: 60_000 },
  () => {
    const directory = mkdtempSync(join(tmpdir(), "fon-seed-"));
    const data = join(directory, "data");
    mkdirSync(data);
    writeFileSync(
      join(data, "nastavnici.csv"),
      `id_nastavnika,ime,prezime,sifra_katedre,email,zvanje
TEST-PROF,Test,Profesor,MVP-K15,profesor@example.com,Redovni profesor
TEST-ASST,Test,Asistent,,asistent@example.com,Asistent
TEST-UNKNOWN,Test,Nepoznat,,,
`,
    );
    writeFileSync(
      join(data, "studenti.csv"),
      `broj_indeksa,ime,prezime,godina_studija,smer,modul
2024/0001,Test,Student,,,
`,
    );
    writeFileSync(
      join(data, "predmeti.csv"),
      "sifra_predmeta,naziv_u_rasporedu\nTEST-COURSE,Projektovanje softvera\n",
    );
    writeFileSync(
      join(data, "upisani_predmeti.csv"),
      "broj_indeksa,sifra_predmeta,skolska_godina,izvor\n",
    );
    writeFileSync(
      join(data, "nastavni_plan.csv"),
      "program,godina_studija,sifra_predmeta\n",
    );
    writeFileSync(
      join(data, "moderatori.csv"),
      `id_nastavnika,sifra_predmeta,skolska_godina,status
TEST-PROF,TEST-COURSE,2026/27,predlog za potvrdu
TEST-ASST,TEST-COURSE,2026/27,predlog za potvrdu
TEST-UNKNOWN,TEST-COURSE,2026/27,predlog za potvrdu
`,
    );
    const env = {
      ...process.env,
      APP_DB: join(directory, "test.sqlite"),
      SEED_DATA_DIR: data,
      SEED_ASSIGNMENTS_REPORT: "",
      SEED_ACADEMIC_YEAR: "2026/27",
    };
    const run = (script: string, ...args: string[]) =>
      execFileSync(process.execPath, [script, ...args], {
        env,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    let db: DatabaseSync | undefined;
    try {
      const classesOutput = execFileSync("npm", ["run", "db:classes"], {
        env,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      assert.match(classesOutput, /novokreirani: 3/);
      db = new DatabaseSync(env.APP_DB);
      assert.equal(db.prepare("SELECT count(*) AS n FROM users").get()?.n, 6);
      assert.equal(
        db.prepare("SELECT 1 FROM users WHERE username = '2024/0001'").get(),
        undefined,
      );
      for (const user of db
        .prepare(
          "SELECT role, credential, activated FROM users WHERE role <> 'student'",
        )
        .all()) {
        assert.equal(user.activated, 1);
        assert(
          compareSync(
            user.role === "admin" ? "admin" : "moderator",
            String(user.credential),
          ),
        );
      }
      assert.equal(
        db.prepare("SELECT count(*) AS n FROM moderators").get()?.n,
        4,
      );
      assert.equal(
        db
          .prepare(
            "SELECT count(*) AS n FROM attendance WHERE status IS NOT NULL",
          )
          .get()?.n,
        0,
      );
      db.close();
      db = undefined;
      const output = execFileSync("npm", ["run", "db:seed"], {
        env,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      assert.match(output, /novokreirani: 0/);
      db = new DatabaseSync(env.APP_DB);
      assert.equal(db.prepare("SELECT count(*) AS n FROM users").get()?.n, 7);
      assert.equal(
        db
          .prepare("SELECT count(*) AS n FROM users WHERE role = 'student'")
          .get()?.n,
        2,
      );
      assert.equal(
        db
          .prepare("SELECT username FROM users WHERE username = '2024/0001'")
          .get()?.username,
        "2024/0001",
      );
      for (const user of db
        .prepare("SELECT username, role, credential, activated FROM users")
        .all()) {
        assert.equal(user.activated, 1);
        assert(
          compareSync(
            user.role === "admin"
              ? "admin"
              : user.role === "student"
                ? "student"
                : "moderator",
            String(user.credential),
          ),
        );
      }
      const professor = db
        .prepare(
          "SELECT id, role, department, email FROM users WHERE username = 'TEST-PROF'",
        )
        .get()!;
      const assistant = db
        .prepare(
          "SELECT id, department FROM users WHERE username = 'TEST-ASST'",
        )
        .get()!;
      assert.equal(professor.role, "moderator");
      assert.equal(professor.email, "profesor@example.com");
      assert.equal(assistant.department, null);
      assert.equal(
        db
          .prepare("SELECT profesor FROM moderators WHERE user_id = ?")
          .get(professor.id!)?.profesor,
        1,
      );
      assert.equal(
        db
          .prepare("SELECT profesor FROM moderators WHERE user_id = ?")
          .get(assistant.id!)?.profesor,
        0,
      );
      assert.equal(
        db
          .prepare(
            "SELECT profesor FROM moderators m JOIN users u ON u.id = m.user_id WHERE u.username = 'TEST-UNKNOWN'",
          )
          .get()?.profesor,
        0,
      );
      assert.equal(
        db
          .prepare(
            "SELECT count(*) AS n FROM moderators WHERE user_id = ? AND academic_year <> '2026/27'",
          )
          .get(professor.id!)?.n,
        0,
      );
      db.prepare("INSERT INTO auth_sessions VALUES ('session-prof', ?, ?)").run(
        professor.id!,
        Date.now() + 60_000,
      );
      db.prepare("INSERT INTO auth_sessions VALUES ('session-asst', ?, ?)").run(
        assistant.id!,
        Date.now() + 60_000,
      );
      const baseline = db
        .prepare("SELECT * FROM attendance ORDER BY class_id, student_id")
        .all();
      run("scripts/seed.ts");
      assert.equal(
        db
          .prepare(
            "SELECT token FROM auth_sessions WHERE token = 'session-prof'",
          )
          .get()?.token,
        "session-prof",
      );
      assert.equal(
        db
          .prepare("SELECT profesor FROM moderators WHERE user_id = ?")
          .get(professor.id!)?.profesor,
        1,
      );
      const before = db
        .prepare("SELECT credential FROM users WHERE username = 'TEST-ASST'")
        .get()?.credential;
      const activationOutput = run("scripts/reactivate-user.ts", "TEST-PROF");
      const code = /^TEST-PROF: (\S+)$/m.exec(activationOutput)?.[1];
      assert(code);
      const updated = db
        .prepare(
          "SELECT credential, activated FROM users WHERE username = 'TEST-PROF'",
        )
        .get()!;
      assert.equal(updated.activated, 0);
      assert(compareSync(code, String(updated.credential)));
      assert(!compareSync("moderator", String(updated.credential)));
      assert.equal(
        db
          .prepare("SELECT credential FROM users WHERE username = 'TEST-ASST'")
          .get()?.credential,
        before,
      );
      assert.equal(
        db
          .prepare(
            "SELECT token FROM auth_sessions WHERE token = 'session-prof'",
          )
          .get(),
        undefined,
      );
      assert.equal(
        db
          .prepare(
            "SELECT token FROM auth_sessions WHERE token = 'session-asst'",
          )
          .get()?.token,
        "session-asst",
      );
      run("scripts/seed.ts");
      assert.deepEqual(
        db
          .prepare(
            "SELECT credential, activated FROM users WHERE username = 'TEST-PROF'",
          )
          .get(),
        updated,
      );
      assert.deepEqual(
        db
          .prepare("SELECT * FROM attendance ORDER BY class_id, student_id")
          .all(),
        baseline,
      );
      assert.equal(
        db
          .prepare("SELECT profesor FROM moderators WHERE user_id = ?")
          .get(professor.id!)?.profesor,
        1,
      );
      const credentialsBefore = db
        .prepare("SELECT id, credential, activated FROM users ORDER BY id")
        .all();
      const missing = spawnSync(
        process.execPath,
        ["scripts/reactivate-user.ts", "does-not-exist"],
        { env, encoding: "utf8" },
      );
      assert.notEqual(missing.status, 0);
      assert.deepEqual(
        db
          .prepare("SELECT id, credential, activated FROM users ORDER BY id")
          .all(),
        credentialsBefore,
      );
      const oldGlobalReset = spawnSync(
        process.execPath,
        ["scripts/seed.ts", "--nova-aktivacija"],
        { env, encoding: "utf8" },
      );
      assert.notEqual(oldGlobalReset.status, 0);
      assert.deepEqual(
        db
          .prepare("SELECT id, credential, activated FROM users ORDER BY id")
          .all(),
        credentialsBefore,
      );
      const rerun = run("scripts/seed.ts", "--test-passwords");
      assert.match(rerun, /novokreirani: 0/);
      assert.equal(db.prepare("SELECT count(*) AS n FROM users").get()?.n, 7);
      assert.equal(
        db
          .prepare("SELECT profesor FROM moderators WHERE user_id = ?")
          .get(professor.id!)?.profesor,
        1,
      );
      assert.equal(
        db.prepare("SELECT count(*) AS n FROM auth_sessions").get()?.n,
        0,
      );
      assert.deepEqual(
        db
          .prepare("SELECT * FROM attendance ORDER BY class_id, student_id")
          .all(),
        baseline,
      );
      const audit = run("scripts/check-seed-data.ts");
      assert.match(audit, /jednoznačna grupa: 0/);
      const reports = /^Izveštaji: (.+)$/m.exec(audit)?.[1];
      assert(reports);
      const review = parse(
        readFileSync(join(reports, "nastavnici-dodele-za-potvrdu.csv"), "utf8"),
        { bom: true, columns: true },
      ) as Record<string, string>[];
      assert.equal(review[0].potvrda, "");
      assert.equal(review[0].predlog_ovlascenja, "profesor");
      assert.equal(review[1].predlog_ovlascenja, "asistent");
      assert.equal(review[2].predlog_ovlascenja, "");
      assert.equal(db.prepare("SELECT count(*) AS n FROM users").get()?.n, 7);
      const report = join(directory, "approved.csv");
      writeFileSync(
        report,
        `id_nastavnika,sifra_predmeta,skolska_godina,predlog_ovlascenja
TEST-PROF,TEST-COURSE,2026/27,asistent
TEST-UNKNOWN,TEST-COURSE,2025/26,profesor
TEST-PROF,TEST-COURSE,2025/26,
`,
      );
      execFileSync(process.execPath, ["scripts/seed.ts", "--test-passwords"], {
        env: { ...env, SEED_ASSIGNMENTS_REPORT: report },
        stdio: "pipe",
      });
      assert.equal(
        db
          .prepare(
            "SELECT profesor FROM moderators WHERE user_id = ? AND academic_year = '2026/27'",
          )
          .get(professor.id!)?.profesor,
        0,
      );
      assert.equal(
        db
          .prepare(
            "SELECT profesor FROM moderators WHERE user_id = ? AND academic_year = '2025/26'",
          )
          .get(professor.id!)?.profesor,
        0,
      );
      assert.equal(
        db
          .prepare(
            "SELECT profesor FROM moderators m JOIN users u ON u.id = m.user_id WHERE u.username = 'TEST-UNKNOWN' AND m.academic_year = '2025/26'",
          )
          .get()?.profesor,
        1,
      );
      assert.equal(
        db
          .prepare(
            "SELECT profesor FROM moderators m JOIN users u ON u.id = m.user_id WHERE u.username = 'TEST-UNKNOWN' AND m.academic_year = '2026/27'",
          )
          .get()?.profesor,
        0,
      );
      const beforeInvalid = db
        .prepare("SELECT id, credential, activated FROM users ORDER BY id")
        .all();
      writeFileSync(
        report,
        `id_nastavnika,sifra_predmeta,skolska_godina,predlog_ovlascenja
TEST-PROF,TEST-COURSE,2026/27,administrator
`,
      );
      const invalid = spawnSync(
        process.execPath,
        ["scripts/seed.ts", "--test-passwords"],
        {
          env: { ...env, SEED_ASSIGNMENTS_REPORT: report },
          encoding: "utf8",
        },
      );
      assert.notEqual(invalid.status, 0);
      assert.deepEqual(
        db
          .prepare("SELECT id, credential, activated FROM users ORDER BY id")
          .all(),
        beforeInvalid,
      );
      assert.deepEqual(
        db
          .prepare("SELECT * FROM attendance ORDER BY class_id, student_id")
          .all(),
        baseline,
      );
      assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    } finally {
      db?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  },
);
