import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { compareSync } from "bcryptjs";
const winter = { year: "2026/27" };

test(
  "studenti dobijaju samo FON grupe iz rasporeda predmeta, bez menjanja istorije",
  { timeout: 60_000 },
  () => {
    const directory = mkdtempSync(join(tmpdir(), "fon-student-groups-"));
    const data = join(directory, "data");
    mkdirSync(data);
    const students = Array.from(
      { length: 201 },
      (_, index) =>
        `2024/${String(index + 1).padStart(4, "0")},Student,${index < 100 ? "Aleksić" : "Marković"},ISiT,IGNORISAN MODUL,4`,
    );
    students.push(
      "2024/9999,Nepoznat,Petrović,,,",
      "2020/0001,Stari,Petrović,ISiT,,4",
      "2024/0000,MiO,Petrović,MiO,,1",
    );
    writeFileSync(
      join(data, "studenti.csv"),
      "broj_indeksa,ime,prezime,smer,modul,godina_studija\n" +
        students.join("\n") +
        "\n",
    );
    writeFileSync(
      join(data, "nastavnici.csv"),
      "id_nastavnika,ime,prezime,sifra_katedre,email,zvanje\n",
    );
    writeFileSync(
      join(data, "moderatori.csv"),
      "id_nastavnika,sifra_predmeta,skolska_godina\n",
    );
    writeFileSync(
      join(data, "predmeti.csv"),
      `sifra_predmeta,naziv_u_rasporedu
FIRST,Ekonomija
SECOND,Teorija verovatnoće
THIRD,Projektovanje softvera
FOURTH,Internet tehnologije
ELECTIVE,E-obrazovanje
QUALITY,Osnove kvaliteta
`,
    );
    writeFileSync(
      join(data, "nastavni_plan.csv"),
      `program,godina_studija,sifra_predmeta,modul
ISiT,1,FIRST,
MiO,1,FIRST,
ISiT,2,SECOND,NE KORISTITI
ISiT,3,THIRD,NE KORISTITI
ISiT,4,FOURTH,NE KORISTITI
ISiT,4,ELECTIVE,NE KORISTITI
ISiT,4,QUALITY,NE KORISTITI
`,
    );
    const courses = ["FIRST", "SECOND", "THIRD", "FOURTH", "ELECTIVE"];
    const enrollments: string[] = [];
    for (let index = 1; index <= 201; index += 1)
      for (const course of courses) {
        enrollments.push(
          `2024/${String(index).padStart(4, "0")},${course},${winter.year},Test upis`,
        );
      }
    for (let index = 2; index <= 41; index += 1)
      enrollments.push(
        `2024/${String(index).padStart(4, "0")},QUALITY,${winter.year},Test upis`,
      );
    for (const course of courses.slice(0, 4))
      enrollments.push(`2024/9999,${course},${winter.year},Test upis`);
    enrollments.push(
      "2020/0001,FIRST,2025/26,Istorijski upis",
      `2024/0000,FIRST,${winter.year},Test upis`,
    );
    writeFileSync(
      join(data, "upisani_predmeti.csv"),
      "broj_indeksa,sifra_predmeta,skolska_godina,izvor\n" +
        enrollments.join("\n") +
        "\n",
    );
    const env = {
      ...process.env,
      APP_DB: join(directory, "test.sqlite"),
      SEED_DATA_DIR: data,
      SEED_ACADEMIC_YEAR: winter.year,
      SEED_ASSIGNMENTS_REPORT: "",
    };
    const seed = () =>
      execFileSync(process.execPath, ["scripts/seed.ts", "--test-passwords"], {
        env,
        stdio: "pipe",
      });
    let db: DatabaseSync | undefined;
    try {
      seed();
      db = new DatabaseSync(env.APP_DB);
      const groupsOf = (username: string) =>
        Object.fromEntries(
          db!
            .prepare(
              `SELECT s.name || ' ' || eg.kind AS course, eg.group_code
      FROM enrollment_groups eg JOIN users u ON u.id = eg.student_id JOIN subjects s ON s.id = eg.subject_id
      WHERE u.username = ? ORDER BY course`,
            )
            .all(username)
            .map((row) => [row.course, row.group_code]),
        );
      assert.equal(
        db
          .prepare("SELECT count(*) AS n FROM users WHERE role = 'student'")
          .get()?.n,
        205,
      );
      // Non-module years use FON surname ranges; the 4th-year module groups are split evenly in surname order.
      assert.deepEqual(groupsOf("2024/0001"), {
        "E-obrazovanje P": "D6",
        "E-obrazovanje V": "D6",
        "Ekonomija P": "A1",
        "Ekonomija V": "A1",
        "Internet tehnologije P": "D1",
        "Internet tehnologije V": "D1",
        "Projektovanje softvera P": "C1",
        "Projektovanje softvera V": "C1",
        "Teorija verovatnoće P": "B1",
        "Teorija verovatnoće V": "B1",
      });
      assert.deepEqual(groupsOf("2024/0201"), {
        "E-obrazovanje P": "D7",
        "E-obrazovanje V": "D7",
        "Ekonomija P": "A5",
        "Ekonomija V": "A5",
        "Internet tehnologije P": "D10",
        "Internet tehnologije V": "D10",
        "Projektovanje softvera P": "C4",
        "Projektovanje softvera V": "C4",
        "Teorija verovatnoće P": "B5",
        "Teorija verovatnoće V": "B5",
      });
      const sizes = db
        .prepare(
          `SELECT eg.group_code, count(*) AS n FROM enrollment_groups eg JOIN subjects s ON s.id = eg.subject_id
      WHERE s.name = 'Internet tehnologije' AND eg.kind = 'V' GROUP BY eg.group_code`,
        )
        .all()
        .map((row) => Number(row.n));
      assert.equal(sizes.length, 10);
      assert.equal(
        sizes.reduce((sum, n) => sum + n, 0),
        201,
      );
      assert(Math.max(...sizes) - Math.min(...sizes) <= 1);
      // Module years keep one home group on every subject that lists it; the rest are split across the subject's groups.
      const homes = db
        .prepare(
          `SELECT it.group_code AS home, el.group_code AS elective FROM enrollment_groups it
      JOIN enrollment_groups el ON el.student_id = it.student_id AND el.kind = it.kind
      WHERE it.subject_id = (SELECT id FROM subjects WHERE name = 'Internet tehnologije')
        AND el.subject_id = (SELECT id FROM subjects WHERE name = 'E-obrazovanje')`,
        )
        .all();
      assert.equal(homes.length, 402);
      for (const row of homes) {
        assert(["D6", "D7"].includes(String(row.elective)));
        if (["D6", "D7"].includes(String(row.home)))
          assert.equal(row.elective, row.home);
      }
      const student = Number(
        db.prepare("SELECT id FROM users WHERE username = '2024/0001'").get()
          ?.id,
      );
      assert.equal(
        db
          .prepare(
            `SELECT count(DISTINCT c.subject_id) AS n FROM class_members m JOIN classes c ON c.id = m.class_id
      WHERE m.student_id = ?`,
          )
          .get(student)?.n,
        5,
      );
      assert.equal(
        db
          .prepare("SELECT count(*) AS n FROM groups WHERE code LIKE 'G%'")
          .get()?.n,
        0,
      );
      assert.equal(
        db
          .prepare(
            "SELECT count(*) AS n FROM sqlite_master WHERE name IN ('student_year_groups', 'listening_group_ranges')",
          )
          .get()?.n,
        0,
      );
      assert.equal(
        db
          .prepare("SELECT program FROM users WHERE username = '2024/9999'")
          .get()?.program,
        "MiO",
      );
      assert.deepEqual(groupsOf("2024/9999"), {
        "Ekonomija P": "A16",
        "Ekonomija V": "A16",
      });
      assert.deepEqual(groupsOf("2024/0000"), {
        "Ekonomija P": "A16",
        "Ekonomija V": "A16",
      });
      assert.deepEqual(groupsOf("2020/0001"), {});
      assert.equal(
        db
          .prepare(
            `SELECT count(*) AS n FROM enrollments e JOIN users u ON u.id = e.student_id
      WHERE u.username = '2020/0001' AND e.academic_year = '2025/26'`,
          )
          .get()?.n,
        1,
      );
      assert(
        compareSync(
          "student",
          String(
            db.prepare("SELECT credential FROM users WHERE id = ?").get(student)
              ?.credential,
          ),
        ),
      );
      // Every finished class gets a random status; Osnove kvaliteta requires 51% and 95% of its students meet it.
      assert.equal(
        db
          .prepare(
            `SELECT count(*) AS n FROM attendance a JOIN classes c ON c.id = a.class_id
      WHERE c.end_at <= ? AND c.cancelled = 0 AND a.status IS NULL`,
          )
          .get(Date.now())?.n,
        0,
      );
      const statuses = db
        .prepare(
          `SELECT a.status FROM attendance a JOIN classes c ON c.id = a.class_id
      WHERE c.end_at <= ? GROUP BY a.status`,
        )
        .all(Date.now())
        .map((row) => String(row.status));
      assert.deepEqual(statuses.sort(), ["absent", "present"]);
      assert.deepEqual(
        {
          ...db
            .prepare(
              `SELECT minimum_percent_p, minimum_percent_v FROM subject_rules
      WHERE academic_year = ? AND subject_id = (SELECT id FROM subjects WHERE name = 'Osnove kvaliteta')`,
            )
            .get(winter.year),
        },
        { minimum_percent_p: 51, minimum_percent_v: 51 },
      );
      const quality = db
        .prepare(
          `SELECT a.student_id, count(*) AS planned, sum(a.status = 'present') AS present,
        sum(c.end_at <= ?) AS finished
      FROM attendance a JOIN classes c ON c.id = a.class_id
      WHERE c.cancelled = 0 AND c.subject_id = (SELECT id FROM subjects WHERE name = 'Osnove kvaliteta')
      GROUP BY a.student_id, c.kind`,
        )
        .all(Date.now())
        .map((row) => ({
          student: Number(row.student_id),
          required: Math.ceil(Number(row.planned) * 0.51),
          present: Number(row.present),
          finished: Number(row.finished),
        }));
      const qualityStudents = new Set(quality.map((row) => row.student));
      assert.equal(qualityStudents.size, 40);
      if (quality.every((row) => row.finished >= row.required)) {
        const failing = new Set(
          quality
            .filter((row) => row.present < row.required)
            .map((row) => row.student),
        );
        assert.equal(
          qualityStudents.size - failing.size,
          Math.ceil(qualityStudents.size * 0.95),
        );
      }
      const old = Number(
        db
          .prepare(
            `SELECT id FROM classes WHERE kind = 'V' AND start_at < ?
      AND subject_id = (SELECT id FROM subjects WHERE name = 'Projektovanje softvera') LIMIT 1`,
          )
          .get(Date.now())?.id,
      );
      assert(old);
      db.prepare(
        `INSERT INTO attendance (class_id, student_id, status, group_code) VALUES (?, ?, 'present', 'C1')
      ON CONFLICT(class_id, student_id) DO UPDATE SET status = 'present', group_code = 'C1'`,
      ).run(old, student);
      db.prepare(
        `INSERT INTO attendance_changes (class_id, student_id, previous, status, reason, changed_by, changed_at)
      VALUES (?, ?, 'absent', 'present', 'Istorija', (SELECT id FROM users WHERE username = 'moderator'), ?)`,
      ).run(old, student, Date.now());
      const history = db
        .prepare(
          "SELECT * FROM attendance WHERE class_id = ? AND student_id = ?",
        )
        .get(old, student);
      const audit = db
        .prepare(
          "SELECT * FROM attendance_changes WHERE class_id = ? AND student_id = ?",
        )
        .all(old, student);
      db.prepare(
        `UPDATE enrollment_groups SET group_code = 'A2' WHERE student_id = ? AND kind = 'P'
      AND subject_id = (SELECT id FROM subjects WHERE name = 'Ekonomija')`,
      ).run(student);
      seed();
      assert.deepEqual(
        db
          .prepare(
            "SELECT * FROM attendance WHERE class_id = ? AND student_id = ?",
          )
          .get(old, student),
        history,
      );
      assert.deepEqual(
        db
          .prepare(
            "SELECT * FROM attendance_changes WHERE class_id = ? AND student_id = ?",
          )
          .all(old, student),
        audit,
      );
      assert.equal(groupsOf("2024/0001")["Ekonomija P"], "A2");
      assert.equal(
        db
          .prepare(
            "SELECT count(*) AS n FROM enrollment_groups WHERE student_id = ?",
          )
          .get(student)?.n,
        10,
      );
      assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    } finally {
      db?.close();
      rmSync(directory, { recursive: true, force: true });
    }
  },
);
