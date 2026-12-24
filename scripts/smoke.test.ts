import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { academicYear, localDate, periodForDate } from "../lib/dates.ts";
import { attendanceReturn } from "../lib/auth-return.ts";
import { attendanceRequirement } from "../lib/attendance-rules.ts";
import { attendanceWeeks, heatmapStatus, type HeatmapClass } from "../lib/attendance-heatmap.ts";

test("nedelje prisustva prate kalendar, a budući časovi nisu odsustva", () => {
  const weeks = attendanceWeeks("2026-09-28", "2026-12-25");
  assert.equal(weeks.length, 13);
  assert.equal(weeks[0], "2026-09-28");
  assert.equal(weeks.at(-1), "2026-12-21");
  assert.deepEqual(attendanceWeeks("2026-12-27", "2027-01-05"), [
    "2026-12-21", "2026-12-28", "2027-01-04",
  ]);
  const item: HeatmapClass = {
    id: 1, kind: "P", date: "2026-12-23",
    start_at: 100, end_at: 200, status: null,
    group: "C4", room: "Test", elsewhere: false,
  };
  assert.equal(heatmapStatus(item, 99), "future");
  assert.equal(heatmapStatus(item, 100), "active");
  assert.equal(heatmapStatus(item, 200), "absent");
  assert.equal(heatmapStatus({ ...item, status: "present" }, 150), "present");
  assert.equal(heatmapStatus({ ...item, status: "present", elsewhere: true }, 300), "present");
  assert.equal(heatmapStatus({ ...item, status: "absent" }, 300), "absent");
});

test("period obuhvata poslednji dan semestra i zatim prelazi na sledeći", () => {
  const periods = [
    {
      academic_year: "2026/27",
      semester: "zimski",
      date_from: "2026-09-28",
      date_to: "2026-12-25",
    },
    {
      academic_year: "2026/27",
      semester: "letnji",
      date_from: "2027-03-01",
      date_to: "2027-05-28",
    },
  ];
  assert.equal(periodForDate(periods, "2026-12-25"), periods[0]);
  assert.equal(periodForDate(periods, "2026-12-26"), periods[1]);
  assert.equal(periodForDate([], "2027-03-01"), undefined);
});

test("minimum je procenat planiranih termina, uz zaokruživanje naviše", () => {
  assert.deepEqual(attendanceRequirement(13, 9, 70), {
    planned: 13,
    present: 9,
    minimum: 70,
    required: 10,
    percentage: 69.23,
    meetsMinimum: false,
  });
  assert.equal(attendanceRequirement(13, 10, 70).meetsMinimum, true);
  assert.equal(attendanceRequirement(13, 0, null).meetsMinimum, true);
  assert.equal(attendanceRequirement(0, 0, 70).meetsMinimum, null);
});

test("migracija čuva istoriju, godišnje dodele i uklanja samo buduće kratke termine", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    for (const name of readdirSync("db")
      .filter((name) => name.endsWith(".sql") && name < "007")
      .sort()) {
      db.exec(readFileSync(`db/${name}`, "utf8"));
    }
    db.exec(`INSERT INTO departments VALUES ('TEST', 'Test katedra');
      INSERT INTO users (id, username, first_name, last_name, role, credential) VALUES
      (1, 'teacher', 'Test', 'Nastavnik', 'moderator', 'unused'),
      (2, 'student', 'Test', 'Student', 'student', 'unused');
      INSERT INTO subjects (id, name, department) VALUES (1, 'Teorija sistema', 'TEST');
      UPDATE users SET department = 'TEST' WHERE id = 1;
      INSERT INTO subject_rules VALUES (1, '2025/26', 2, 2, 5, 7), (1, '2026/27', 2, 2, 5, 7);
      INSERT INTO moderators VALUES (1, 1);`);
    const now = Date.now();
    const create =
      db.prepare(`INSERT INTO classes (id, subject_id, academic_year, kind, date, start_at, end_at, room)
      VALUES (?, 1, '2026/27', 'V', ?, ?, ?, '09/08')`);
    create.run(
      1,
      localDate(new Date(now - 86_400_000)),
      now - 86_400_000,
      now - 86_400_000 + 2_700_000,
    );
    create.run(
      2,
      localDate(new Date(now + 86_400_000)),
      now + 86_400_000,
      now + 86_400_000 + 2_700_000,
    );
    create.run(
      3,
      localDate(new Date(now + 2 * 86_400_000)),
      now + 2 * 86_400_000,
      now + 2 * 86_400_000 + 2_700_000,
    );
    db.exec(`INSERT INTO attendance (class_id, student_id, tracked, status) VALUES
      (1, 2, 1, 'present'), (2, 2, 1, NULL), (3, 2, 1, 'present');
      INSERT INTO attendance_changes (class_id, student_id, previous, status, reason, changed_by, changed_at)
      VALUES (1, 2, 'absent', 'present', 'Istorija', 1, 1);`);
    db.exec(`INSERT INTO groups VALUES ('C4', 3, 'ISiT', NULL), ('C5', 3, 'ISiT', NULL);
      UPDATE users SET group_code = 'C4' WHERE id = 2;
      INSERT INTO enrollments VALUES (2, 1, '2026/27', 'Test');
      INSERT INTO class_groups VALUES (1, 'C4'), (3, 'C4');
      INSERT INTO enrollment_groups VALUES (2, 1, '2026/27', 'P', 'C5');`);
    const history = db
      .prepare(
        "SELECT class_id, student_id, status, group_code FROM attendance WHERE class_id = 1",
      )
      .get();
    for (const name of readdirSync("db")
      .filter((name) => name.endsWith(".sql") && name >= "007")
      .sort()) {
      db.exec(readFileSync(`db/${name}`, "utf8"));
    }
    assert.deepEqual(
      db
        .prepare(
          "SELECT class_id, student_id, status, group_code FROM attendance WHERE class_id = 1",
        )
        .get(),
      history,
    );
    assert.deepEqual(
      db
        .prepare("SELECT group_code FROM enrollment_groups ORDER BY kind")
        .all()
        .map((row) => row.group_code),
      ["C5", "C4"],
    );
    assert.deepEqual(
      db
        .prepare("SELECT class_id FROM class_members ORDER BY class_id")
        .all()
        .map((row) => row.class_id),
      [1, 3],
    );
    assert.equal(
      db
        .prepare("SELECT reason FROM attendance_changes WHERE class_id = 1")
        .get()?.reason,
      "Istorija",
    );
    assert.equal(
      db.prepare("SELECT id FROM classes WHERE id = 2").get(),
      undefined,
    );
    assert.equal(
      db.prepare("SELECT id FROM classes WHERE id = 3").get()?.id,
      3,
    );
    assert.deepEqual(
      db
        .prepare(
          "SELECT academic_year, profesor FROM moderators ORDER BY academic_year",
        )
        .all()
        .map((row) => ({ ...row })),
      [
        { academic_year: "2025/26", profesor: 0 },
        { academic_year: "2026/27", profesor: 0 },
      ],
    );
    assert.equal(
      db.prepare("SELECT count(*) AS n FROM subject_rules").get()?.n,
      2,
    );
    assert.equal(
      db
        .prepare(
          "SELECT minimum_percent_v FROM subject_rules WHERE academic_year = '2025/26'",
        )
        .get()?.minimum_percent_v,
      null,
    );
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});

test("povratak nakon prijave dozvoljava samo lokalni QR link", () => {
  const path = `/prisustvo/123/${"a".repeat(43)}`;
  assert.equal(attendanceReturn(path), path);
  for (const value of [
    "https://example.com",
    "//example.com",
    "/admin",
    `${path}?next=/admin`,
    `${path}#test`,
    "/prisustvo/0/invalid",
    [path],
    undefined,
  ]) {
    assert.equal(attendanceReturn(value), "");
  }
});

test(
  "aktivacija, uloge, QR prijava, aktivni časovi i grupna ispravka evidencije",
  { timeout: 60_000 },
  async () => {
    const directory = mkdtempSync(join(tmpdir(), "fon-smoke-"));
    const env: NodeJS.ProcessEnv & { APP_DB: string } = {
      ...process.env,
      APP_DB: join(directory, "test.sqlite"),
    };
    const portProbe = createServer().listen(0, "127.0.0.1");
    await once(portProbe, "listening");
    const address = portProbe.address();
    assert(address && typeof address === "object");
    const port = address.port;
    await new Promise<void>((resolve) => portProbe.close(() => resolve()));
    const base = `http://127.0.0.1:${port}`;
    const browserOrigin = process.env.APP_PUBLIC_ORIGIN || base;
    env.APP_ALLOWED_ORIGINS = [
      process.env.APP_ALLOWED_ORIGINS,
      base,
    ].filter(Boolean).join(",");
    execFileSync(process.execPath, ["scripts/seed.ts"], {
      env,
      encoding: "utf8",
    });
    const server = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "start",
        "--hostname",
        "127.0.0.1",
        "--port",
        String(port),
      ],
      { env, stdio: "ignore" },
    );
    const database = new DatabaseSync(env.APP_DB);
    const winter = { year: "2026/27", from: "2026-09-28", to: "2026-12-25" };

    async function api(
      path: string,
      {
        method = "GET",
        cookie,
        data,
        origin = browserOrigin,
      }: {
        method?: string;
        cookie?: string;
        data?: Record<string, unknown>;
        origin?: string;
      } = {},
    ) {
      const response = await fetch(`${base}/api${path}`, {
        method,
        headers: {
          ...(cookie ? { cookie } : {}),
          ...(method === "GET"
            ? {}
            : { "Content-Type": "application/json", Origin: origin }),
        },
        body: method === "GET" ? undefined : JSON.stringify(data ?? {}),
      });
      return {
        status: response.status,
        value: await response.json(),
        cookie: response.headers.get("set-cookie")?.split(";")[0],
        secureCookie: /;\s*Secure(?:;|$)/i.test(
          response.headers.get("set-cookie") ?? "",
        ),
      };
    }

    try {
      for (let i = 0; i < 100; i += 1) {
        const response = await fetch(base).catch(() => null);
        if (response?.ok) break;
        if (i === 99) throw new Error("Lokalni Next server nije pokrenut.");
        await new Promise((resolve) => setTimeout(resolve, 75));
      }

      async function activate(username: string) {
        const activation = execFileSync(
          process.execPath,
          ["scripts/reactivate-user.ts", username],
          { env, encoding: "utf8" },
        );
        const password = new RegExp(`^${username}: (\\S+)$`, "m").exec(
          activation,
        )?.[1];
        assert(password);
        const result = await api("/auth/register", {
          method: "POST",
          data: {
            username,
            password,
            newPassword: `${username}-test-password`,
          },
        });
        assert.equal(result.status, 200);
        assert(result.cookie);
        assert.equal(
          result.secureCookie,
          new URL(browserOrigin).protocol === "https:",
        );
        return result.cookie;
      }

      assert.equal((await api("/me")).status, 401);
      const docs = await fetch(`${base}/api/docs`);
      assert.equal(docs.status, 200);
      assert.match(docs.headers.get("content-type") ?? "", /text\/html/);
      assert.match(docs.headers.get("content-security-policy") ?? "", /connect-src 'self'/);
      assert.match(await docs.text(), /\/api\/docs\/assets\/swagger-ui-bundle\.js/);
      const spec = await api("/docs/openapi.json");
      assert.equal(spec.status, 200);
      assert.equal(spec.value.openapi, "3.1.0");
      assert.equal(spec.value.servers[0].url, "/api");
      assert(spec.value.paths["/statistics/student"].get);
      assert.equal(spec.value.components.securitySchemes.cookieAuth.name, "fon_session");
      for (const [asset, type] of [
        ["swagger-ui.css", "text/css"],
        ["swagger-ui-bundle.js", "text/javascript"],
        ["initializer.js", "text/javascript"],
      ]) {
        const response = await fetch(`${base}/api/docs/assets/${asset}`);
        assert.equal(response.status, 200, asset);
        assert(response.headers.get("content-type")?.startsWith(type));
        assert((await response.text()).length > 100);
      }
      for (const asset of ["missing.js", "constructor"]) {
        const response = await fetch(`${base}/api/docs/assets/${asset}`);
        assert.equal(response.status, 404);
      }
      const anonymous = await api("/me?optional");
      assert.equal(anonymous.status, 200);
      assert.equal(anonymous.value, null);
      const admin = await activate("admin");
      const student = await activate("student");
      const moderator = await activate("moderator");
      for (const entry of (process.env.APP_ALLOWED_ORIGINS ?? "")
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean)) {
        const origin = new URL(entry);
        const login = await api("/auth/login", {
          method: "POST",
          origin: origin.origin,
          data: { username: "student", password: "student-test-password" },
        });
        assert.equal(login.status, 200);
        assert.ok(login.cookie);
        assert.equal(login.secureCookie, origin.protocol === "https:");
      }
      const wrongScheme = new URL(browserOrigin);
      wrongScheme.protocol =
        wrongScheme.protocol === "https:" ? "http:" : "https:";
      assert.equal(
        (
          await api("/me", {
            method: "PATCH",
            cookie: student,
            origin: wrongScheme.origin,
            data: { email: "test@example.com" },
          })
        ).status,
        403,
      );
      const calendar = await api("/calendar?year=2026", { cookie: student });
      assert.equal(calendar.status, 200);
      const calendarDays = new Map<string, { name: string; activity: string }>(
        calendar.value.map((day: { date: string }) => [day.date, day]),
      );
      assert.equal(calendarDays.get("2026-01-12")?.activity, "teaching");
      assert.equal(
        calendarDays.get("2026-02-18")?.name,
        "Januarski ispitni rok",
      );
      assert.equal(calendarDays.get("2026-02-18")?.activity, "exam");
      assert.equal(calendarDays.get("2026-02-07")?.activity, "midterm");
      const options = await api("/admin/options", { cookie: admin });
      const subjectId = options.value.subjects.find(
        (subject: { name: string }) =>
          subject.name === "Projektovanje softvera",
      ).id;
      const studentId = (await api("/me", { cookie: student })).value.id;
      const moderatorUser = (await api("/me", { cookie: moderator })).value;
      const moderatorId = moderatorUser.id;
      const other = options.value.subjects.find(
        (subject: { department: string | null }) =>
          subject.department && subject.department !== moderatorUser.department,
      );
      assert.equal(
        (
          await api(`/organization?academicYear=${winter.year}`, {
            cookie: moderator,
          })
        ).status,
        403,
      );
      const deniedPage = await fetch(`${base}/organizacija`, {
        headers: { cookie: moderator },
        redirect: "manual",
      });
      assert.equal(deniedPage.status, 307);
      assert.equal(deniedPage.headers.get("location"), "/moderacija");
      assert.equal(
        (await api("/organization", { cookie: student })).status,
        403,
      );
      assert.equal((await api("/organization")).status, 401);
      assert.equal(
        (
          await api("/organization/team", {
            method: "POST",
            cookie: admin,
            data: {
              userId: moderatorId,
              subjectId,
              academicYear: winter.year,
              profesor: false,
            },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api("/organization/team", {
            method: "POST",
            cookie: admin,
            data: {
              userId: moderatorId,
              subjectId,
              academicYear: winter.year,
              profesor: true,
            },
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await api(
            `/organization?academicYear=${winter.year}&subject=${other.id}`,
            { cookie: moderator },
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await api(
            `/schedule?subject=${other.id}&from=${winter.from}&to=${winter.to}`,
            { cookie: moderator },
          )
        ).status,
        403,
      );
      assert.equal(
        (await api("/admin/options", { cookie: student })).status,
        403,
      );

      const date = localDate(new Date(Date.now() + 730 * 86_400_000));
      const futureYear = academicYear(date);
      assert.equal(
        (
          await api("/organization/team", {
            method: "POST",
            cookie: admin,
            data: {
              userId: moderatorId,
              subjectId,
              academicYear: futureYear,
              profesor: true,
            },
          })
        ).status,
        200,
      );
      database
        .prepare("INSERT INTO enrollments VALUES (?, ?, ?, 'Test')")
        .run(studentId, subjectId, academicYear(date));
      for (const kind of ["P", "V"])
        database
          .prepare("INSERT INTO enrollment_groups VALUES (?, ?, ?, ?, 'C4')")
          .run(studentId, subjectId, futureYear, kind);
      const fields = {
        subjectId,
        date,
        groups: ["C4"],
        kind: "V",
        start: "10:00",
        end: "12:00",
        room: "Demo",
      };
      assert.equal(
        (
          await api("/classes", {
            method: "POST",
            cookie: admin,
            data: { ...fields, end: "10:45" },
          })
        ).status,
        400,
      );
      const submissions = await Promise.all([
        api("/classes", { method: "POST", cookie: admin, data: fields }),
        api("/classes", { method: "POST", cookie: admin, data: fields }),
      ]);
      assert.deepEqual(
        submissions.map((result) => result.status).sort(),
        [201, 409],
        JSON.stringify(submissions),
      );
      const created = submissions.find((result) => result.status === 201)!;
      const classId = created.value.id;
      const filters = await api("/admin/options?filters", {
        cookie: moderator,
      });
      assert(
        filters.value.groups.some((g: { code: string }) => g.code === "C4"),
      );
      assert.equal(filters.value.students, undefined);
      assert.equal(
        (
          await api("/classes", {
            method: "POST",
            cookie: admin,
            data: { ...fields, groups: ["C5"], room: " demo " },
          })
        ).status,
        409,
      );
      const otherYear = await api(
        `/schedule?subject=${subjectId}&from=${date}&to=${date}&academicYear=${winter.year}`,
        { cookie: moderator },
      );
      assert.deepEqual(otherYear.value.classes, []);
      const url = `/classes/${classId}/attendance`;
      assert.equal(
        (await api(url, { method: "POST", cookie: student })).status,
        400,
      );
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: moderator,
            data: { studentId },
          })
        ).status,
        409,
      );
      const qrUrl = `/classes/${classId}/qr`;
      assert.equal(
        (await api(qrUrl, { method: "POST", cookie: moderator })).status,
        409,
      );
      const detail = await api(`/classes/${classId}`, { cookie: moderator });
      assert.equal(detail.value.item.id, classId);
      assert.equal(
        (await api(`/classes/${classId}`, { cookie: student })).status,
        403,
      );
      assert.equal(
        (
          await api(url, {
            method: "PATCH",
            cookie: moderator,
            data: {
              changes: [
                {
                  studentId,
                  previous: "absent",
                  status: "present",
                  reason: "Test",
                },
              ],
            },
          })
        ).status,
        409,
      );
      database
        .prepare("UPDATE classes SET start_at = ?, end_at = ? WHERE id = ?")
        .run(Date.now() - 60_000, Date.now() + 60_000, classId);
      // Active classes must be visible even outside the selected date range.
      const overview = await api(
        `/moderation?from=${winter.from}&to=${winter.to}`,
        { cookie: moderator },
      );
      assert(
        overview.value.active.some(
          (item: { id: number }) => item.id === classId,
        ),
      );
      assert.equal(
        (await api("/moderation?from=x&to=y", { cookie: moderator })).status,
        400,
      );
      assert.equal(
        (
          await api(`/moderation?from=${winter.from}&to=${winter.to}`, {
            cookie: student,
          })
        ).status,
        403,
      );
      assert.equal(
        (await api(qrUrl, { method: "POST", cookie: admin })).status,
        200,
      );
      assert.equal(
        (await api(qrUrl, { method: "POST", cookie: student })).status,
        403,
      );
      const qr = await api(qrUrl, {
        method: "POST",
        cookie: moderator,
        origin: base,
      });
      assert.equal(qr.status, 200);
      assert(qr.value.image.startsWith("data:image/png;base64,"));
      assert.equal(new URL(qr.value.url).origin, base);
      const token = new URL(qr.value.url).pathname.split("/").at(-1)!;
      assert.equal(token.length, 43);
      assert.equal(
        (await api(url, { method: "POST", data: { token } })).status,
        401,
      );
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: student,
            data: { token: "x".repeat(43) },
          })
        ).status,
        403,
      );
      assert.equal(
        (await api(url, { method: "POST", cookie: moderator, data: { token } }))
          .status,
        403,
      );
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: moderator,
            data: { token, studentId },
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: student,
            data: { studentId },
          })
        ).status,
        403,
      );
      const landing = await fetch(`${base}/prisustvo/${classId}/${token}`);
      assert.equal(landing.status, 200);
      // Merely fetching the landing page (e.g. a QR scanner preview) must not mark attendance.
      assert.equal(
        database
          .prepare(
            "SELECT status FROM attendance WHERE class_id = ? AND student_id = ?",
          )
          .get(classId, studentId)?.status,
        null,
      );
      const loginPage = await fetch(
        `${base}/prijava?next=${encodeURIComponent(`/prisustvo/${classId}/${token}`)}`,
      );
      assert.equal(loginPage.status, 200);
      assert((await loginPage.text()).includes("Nakon prijave"));
      const newQr = await api(qrUrl, { method: "POST", cookie: moderator });
      const newToken = new URL(newQr.value.url).pathname.split("/").at(-1)!;
      assert.notEqual(token, newToken);
      assert.equal(
        (await api(url, { method: "POST", cookie: student, data: { token } }))
          .status,
        403,
      );
      database
        .prepare("UPDATE attendance_qr SET expires_at = ? WHERE class_id = ?")
        .run(Date.now() - 1, classId);
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: student,
            data: { token: newToken },
          })
        ).status,
        403,
      );
      const currentQr = await api(qrUrl, { method: "POST", cookie: moderator });
      const currentToken = new URL(currentQr.value.url).pathname
        .split("/")
        .at(-1)!;
      database
        .prepare(
          "DELETE FROM moderators WHERE user_id = ? AND subject_id = ? AND academic_year = ?",
        )
        .run(moderatorId, subjectId, futureYear);
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: student,
            data: { token: currentToken },
          })
        ).status,
        403,
      );
      database
        .prepare("INSERT INTO moderators VALUES (?, ?, ?, 1)")
        .run(moderatorId, subjectId, futureYear);
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: student,
            data: { token: currentToken },
          })
        ).value.status,
        "present",
      );
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: student,
            data: { token: currentToken },
          })
        ).value.status,
        "present",
      );
      // A second member of the exact class can be marked manually; a nonmember cannot.
      const secondId = Number(
        database
          .prepare(
            `INSERT INTO users
       (username, first_name, last_name, role, credential, activated)
       SELECT 'student2', 'Drugi', 'Student', role, credential, activated FROM users WHERE id = ? RETURNING id`,
          )
          .get(studentId)?.id,
      );
      const outsiderId = Number(
        database
          .prepare(
            `INSERT INTO users
       (username, first_name, last_name, role, credential, activated)
       SELECT 'outsider', 'Druga', 'Grupa', role, credential, activated FROM users WHERE id = ? RETURNING id`,
          )
          .get(studentId)?.id,
      );
      database
        .prepare(
          "INSERT INTO attendance (class_id, student_id, group_code) VALUES (?, ?, 'C4')",
        )
        .run(classId, secondId);
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: moderator,
            data: { studentId: outsiderId },
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: moderator,
            data: { studentId: secondId },
          })
        ).status,
        200,
      );
      const outsider = await api("/auth/login", {
        method: "POST",
        data: { username: "outsider", password: "student-test-password" },
      });
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: outsider.cookie,
            data: { token: currentToken },
          })
        ).status,
        404,
      );
      // An enrolled student from another group may check in; their own class that week is credited instead.
      const visitorId = Number(
        database
          .prepare(
            `INSERT INTO users
       (username, first_name, last_name, role, credential, activated)
       SELECT 'visitor', 'Gost', 'Student', role, credential, activated FROM users WHERE id = ? RETURNING id`,
          )
          .get(studentId)?.id,
      );
      database
        .prepare("INSERT INTO enrollments VALUES (?, ?, ?, 'Test')")
        .run(visitorId, subjectId, futureYear);
      const homeId = Number(
        database
          .prepare(
            `INSERT INTO classes (subject_id, academic_year, kind, date, start_at, end_at, room)
       VALUES (?, ?, 'V', ?, ?, ?, 'Demo gost') RETURNING id`,
          )
          .get(
            subjectId,
            futureYear,
            date,
            Date.now() + 7_200_000,
            Date.now() + 10_800_000,
          )?.id,
      );
      database
        .prepare("INSERT INTO attendance (class_id, student_id) VALUES (?, ?)")
        .run(homeId, visitorId);
      const visitor = await api("/auth/login", {
        method: "POST",
        data: { username: "visitor", password: "student-test-password" },
      });
      const visit = await api(url, {
        method: "POST",
        cookie: visitor.cookie,
        data: { token: currentToken },
      });
      assert.equal(visit.status, 200, JSON.stringify(visit.value));
      assert.equal(visit.value.guest, true);
      assert.deepEqual(
        {
          ...database
            .prepare(
              "SELECT status, guest, linked_class_id FROM attendance WHERE class_id = ? AND student_id = ?",
            )
            .get(classId, visitorId),
        },
        { status: "present", guest: 1, linked_class_id: homeId },
      );
      const homeRoster = await api(`/classes/${homeId}/attendance`, {
        cookie: moderator,
      });
      assert.equal(
        homeRoster.value.find((item: { id: number }) => item.id === visitorId)
          .status,
        "elsewhere",
      );
      const visitorSchedule = await api(`/schedule?from=${date}&to=${date}`, {
        cookie: visitor.cookie,
      });
      assert.deepEqual(
        visitorSchedule.value.classes
          .map((item: { id: number; status: string; guest: boolean }) => [
            item.id,
            item.status,
            item.guest,
          ])
          .sort(),
        [
          [classId, "present", true],
          [homeId, "elsewhere", false],
        ].sort(),
      );
      const roster = await api(url, { cookie: moderator });
      assert.deepEqual(
        roster.value.map((item: { id: number }) => item.id).sort(),
        [studentId, secondId, visitorId].sort(),
      );
      assert(
        roster.value.every(
          (item: { id: number; guest: boolean; group_code: string }) =>
            item.guest ? item.id === visitorId : item.group_code === "C4",
        ),
      );
      const foreignClass = database
        .prepare("SELECT id FROM classes WHERE subject_id = ? LIMIT 1")
        .get(other.id);
      assert(foreignClass);
      assert.equal(
        (await api(`/classes/${foreignClass.id}`, { cookie: moderator }))
          .status,
        403,
      );
      assert.equal(
        (
          await api(`/classes/${foreignClass.id}/qr`, {
            method: "POST",
            cookie: moderator,
          })
        ).status,
        403,
      );
      database
        .prepare("UPDATE classes SET end_at = ? WHERE id = ?")
        .run(Date.now() - 1_000, classId);
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: student,
            data: { token: currentToken },
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: moderator,
            data: { studentId },
          })
        ).status,
        409,
      );
      assert.equal(
        (await api(qrUrl, { method: "POST", cookie: moderator })).status,
        409,
      );
      const entry = {
        studentId,
        previous: "present",
        status: "absent",
        reason: "Ispravka na vežbama",
      };
      const correction = { changes: [entry] };
      assert.equal(
        (await api(url, { method: "PATCH", cookie: student, data: correction }))
          .status,
        403,
      );
      assert.equal(
        (
          await api(url, {
            method: "PATCH",
            cookie: admin,
            data: { changes: [{ ...entry, reason: " " }] },
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await api(url, {
            method: "PATCH",
            cookie: moderator,
            data: { changes: [{ ...entry, reason: " " }] },
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await api(url, {
            method: "PATCH",
            cookie: moderator,
            data: { changes: [entry, entry] },
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await api(url, {
            method: "PATCH",
            cookie: moderator,
            data: {
              changes: [entry, { ...entry, studentId: outsiderId }],
            },
          })
        ).status,
        404,
      );
      assert.equal(
        database
          .prepare(
            "SELECT status FROM attendance WHERE class_id = ? AND student_id = ?",
          )
          .get(classId, studentId)?.status,
        "present",
      );
      assert.equal(
        (
          await api(url, {
            method: "PATCH",
            cookie: moderator,
            data: {
              changes: [
                entry,
                { ...entry, studentId: secondId, previous: "absent" },
              ],
            },
          })
        ).status,
        409,
      );
      assert.equal(
        database
          .prepare(
            "SELECT status FROM attendance WHERE class_id = ? AND student_id = ?",
          )
          .get(classId, studentId)?.status,
        "present",
      );
      assert.equal(
        (
          await api(url, {
            method: "PATCH",
            cookie: moderator,
            data: correction,
          })
        ).status,
        200,
      );
      assert.equal(
        (await api(url, { cookie: moderator })).value.find(
          (item: { id: number }) => item.id === studentId,
        ).status,
        "absent",
      );
      assert.equal(
        database
          .prepare(
            "SELECT previous FROM attendance_changes WHERE class_id = ? ORDER BY id DESC LIMIT 1",
          )
          .get(classId)?.previous,
        "present",
      );
      // A stale review cannot overwrite someone else's correction.
      assert.equal(
        (
          await api(url, {
            method: "PATCH",
            cookie: moderator,
            data: correction,
          })
        ).status,
        409,
      );
      const auditCount = database
        .prepare(
          "SELECT count(*) AS n FROM attendance_changes WHERE class_id = ?",
        )
        .get(classId)?.n;
      assert.equal(
        (
          await api(url, {
            method: "PATCH",
            cookie: moderator,
            data: {
              changes: [
                { ...entry, previous: "absent", status: "present" },
                { ...entry, studentId: secondId },
              ],
            },
          })
        ).status,
        200,
      );
      assert.equal(
        Number(
          database
            .prepare(
              "SELECT count(*) AS n FROM attendance_changes WHERE class_id = ?",
            )
            .get(classId)?.n,
        ),
        Number(auditCount) + 2,
      );
      const stats = await api(`/statistics?from=${date}&to=${date}&group=C4`, {
        cookie: admin,
      });
      assert.equal(stats.value[0].absent, 1);
      // Administrator may correct attendance, too; stale reviews still cannot overwrite it.
      assert.equal(
        (
          await api(url, {
            method: "PATCH",
            cookie: admin,
            data: {
              changes: [
                {
                  ...entry,
                  studentId: secondId,
                  previous: "absent",
                  status: "present",
                },
              ],
            },
          })
        ).status,
        200,
      );

      const assistantId = Number(
        database
          .prepare(
            `INSERT INTO users
       (username, first_name, last_name, role, department, credential, activated)
       SELECT 'assistant-test', 'Test', 'Asistent', role, department, credential, activated FROM users WHERE id = ? RETURNING id`,
          )
          .get(moderatorId)?.id,
      );
      const assistant = (
        await api("/auth/login", {
          method: "POST",
          data: {
            username: "assistant-test",
            password: "moderator-test-password",
          },
        })
      ).cookie!;
      const context = { subjectId, academicYear: futureYear };
      const teamData = { ...context, userId: assistantId, profesor: false };
      assert.equal(
        (
          await api("/organization/team", {
            method: "POST",
            cookie: moderator,
            data: teamData,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await api(`/organization?academicYear=${futureYear}`, {
            cookie: assistant,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api(
            `/organization?academicYear=${futureYear}&subject=${subjectId}`,
            { cookie: moderator },
          )
        ).status,
        200,
      );
      assert.equal(
        (
          await api("/organization/team", {
            method: "POST",
            cookie: assistant,
            data: teamData,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api("/organization/team", {
            method: "DELETE",
            cookie: assistant,
            data: teamData,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api("/organization/team", {
            method: "POST",
            cookie: moderator,
            data: { ...teamData, profesor: true },
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await api(`/organization?academicYear=${futureYear}`, {
            cookie: assistant,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await api("/organization/team", {
            method: "POST",
            cookie: moderator,
            data: teamData,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await api(`/organization?academicYear=${futureYear}`, {
            cookie: assistant,
          })
        ).status,
        403,
      );
      const ruleData = { ...context, minimumP: null, minimumV: 70 };
      assert.equal(
        (
          await api("/organization/rules", {
            method: "PATCH",
            cookie: admin,
            data: ruleData,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api("/organization/rules", {
            method: "PATCH",
            cookie: assistant,
            data: ruleData,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api("/organization/rules", {
            method: "PATCH",
            cookie: moderator,
            data: { ...ruleData, subjectId: other.id },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api("/organization/rules", {
            method: "PATCH",
            cookie: moderator,
            data: { ...ruleData, academicYear: "2035/36" },
          })
        ).status,
        403,
      );
      const organization = await api(
        `/organization?academicYear=${futureYear}&subject=${subjectId}`,
        { cookie: moderator },
      );
      assert.equal(organization.value.subject.semester, "zimski");
      assert.deepEqual(
        organization.value.groups.map((group: { code: string }) => group.code),
        ["C1", "C2", "C3", "C4", "C5", "C6", "C7"],
      );
      const groupOptionsPath = `/classes/groups?subject=${subjectId}&academicYear=${encodeURIComponent(futureYear)}`;
      assert.equal(
        (await api(groupOptionsPath, { cookie: assistant })).status,
        403,
      );
      assert.equal(
        (await api(groupOptionsPath, { cookie: student })).status,
        403,
      );
      assert.deepEqual(
        (await api(groupOptionsPath, { cookie: admin })).value.groups,
        organization.value.groups,
      );
      assert.equal(
        (
          await api("/classes", {
            method: "POST",
            cookie: admin,
            data: { ...fields, groups: ["A1"] },
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await api(`/classes/${classId}`, {
            method: "PATCH",
            cookie: moderator,
            data: { ...fields, groups: ["A1"] },
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await api("/classes", {
            method: "POST",
            cookie: assistant,
            data: fields,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api(`/classes/${classId}`, {
            method: "PATCH",
            cookie: assistant,
            data: fields,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api(`/classes/${classId}`, {
            method: "PATCH",
            cookie: moderator,
            data: { ...fields, subjectId: other.id },
          })
        ).status,
        403,
      );
      assert.equal((await api(url, { cookie: assistant })).status, 200);
      assert.equal(
        (
          await api(`/classes/${foreignClass.id}/attendance`, {
            cookie: assistant,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api(
            `/statistics?from=${date}&to=${date}&subject=${subjectId}`,
            { cookie: assistant },
          )
        ).status,
        200,
      );
      assert.equal(
        (
          await api(`/statistics?from=${date}&to=${date}&subject=${other.id}`, {
            cookie: assistant,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api(
            `/statistics?from=${date}&to=${date}&subject=${subjectId}`,
            { cookie: student },
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await api(
            `/statistics?from=${date}&to=${date}&subject=${subjectId}&academicYear=2035/36`,
            { cookie: moderator },
          )
        ).status,
        403,
      );

      const from = localDate(
        new Date(Date.parse(`${date}T12:00:00Z`) + 7 * 86_400_000),
      );
      const to = localDate(
        new Date(Date.parse(`${from}T12:00:00Z`) + 14 * 86_400_000),
      );
      const slotData = {
        ...context,
        kind: "V",
        weekday: ((new Date(`${from}T00:00:00Z`).getUTCDay() + 6) % 7) + 1,
        start: "10:15",
        duration: 105,
        groups: ["C4"],
        room: "Org A",
        from,
        to,
      };
      assert.equal(
        (
          await api("/organization/slots", {
            method: "POST",
            cookie: assistant,
            data: slotData,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api("/organization/slots", {
            method: "POST",
            cookie: moderator,
            data: { ...slotData, subjectId: other.id },
          })
        ).status,
        403,
      );
      const slotCount = database
        .prepare("SELECT count(*) AS n FROM weekly_slots")
        .get()?.n;
      for (const cookie of [admin, moderator]) {
        const invalidGroup = await api("/organization/slots", {
          method: "POST",
          cookie,
          data: { ...slotData, groups: ["A1"], confirmConflicts: true },
        });
        assert.equal(invalidGroup.status, 400);
        assert.match(invalidGroup.value.error, /nisu dodeljene ovom predmetu/);
      }
      assert.equal(
        database.prepare("SELECT count(*) AS n FROM weekly_slots").get()?.n,
        slotCount,
      );
      const slot = await api("/organization/slots", {
        method: "POST",
        cookie: moderator,
        data: slotData,
      });
      assert.equal(slot.status, 200, JSON.stringify(slot.value));
      assert.equal(slot.value.saved, true, JSON.stringify(slot.value));
      assert.equal(slot.value.instances, 3);
      const anotherGroup = await api("/organization/slots", {
        method: "POST",
        cookie: moderator,
        data: {
          ...slotData,
          groups: ["C5"],
          room: "Org B",
        },
      });
      assert.equal(
        anotherGroup.value.saved,
        true,
        JSON.stringify(anotherGroup.value),
      );
      for (const change of [
        { groups: ["C4"], room: "Org C" },
        { groups: ["C6"], room: "Org B" },
        { groups: ["C6"], room: "Org A" },
      ]) {
        const conflict = await api("/organization/slots", {
          method: "POST",
          cookie: moderator,
          data: { ...slotData, ...change },
        });
        assert.equal(conflict.value.saved, false);
        assert(conflict.value.warnings.length > 0);
      }
      const confirmedConflict = await api("/organization/slots", {
        method: "POST",
        cookie: moderator,
        data: { ...slotData, confirmConflicts: true },
      });
      assert.equal(confirmedConflict.value.saved, true);
      assert.equal(
        (
          await api("/organization/slots", {
            method: "DELETE",
            cookie: moderator,
            data: { ...context, id: confirmedConflict.value.id },
          })
        ).status,
        200,
      );

      const beforeEvidence = database
        .prepare(
          "SELECT * FROM attendance WHERE class_id = ? ORDER BY student_id",
        )
        .all(classId);
      const beforeAudit = database
        .prepare(
          "SELECT * FROM attendance_changes WHERE class_id = ? ORDER BY id",
        )
        .all(classId);
      const statsPath = `/statistics?from=${date}&to=${to}&subject=${subjectId}&academicYear=${encodeURIComponent(futureYear)}`;
      assert.equal(
        (
          await api("/organization/rules", {
            method: "PATCH",
            cookie: moderator,
            data: ruleData,
          })
        ).status,
        200,
      );
      const afterRule = (
        await api(statsPath, { cookie: assistant })
      ).value.find((item: { kind: string }) => item.kind === "V");
      const studentRule = afterRule.students.find(
        (item: { id: number }) => item.id === studentId,
      );
      assert.equal(studentRule.planned, 4);
      assert.equal(studentRule.required, 3);
      assert.equal(studentRule.percentage, 25);
      assert.equal(studentRule.meetsMinimum, false);
      const heatmapPath = `/statistics/student?subjectId=${subjectId}&academicYear=${encodeURIComponent(futureYear)}&studentId=${studentId}`;
      const heatmap = await api(heatmapPath, { cookie: assistant });
      assert.equal(heatmap.status, 200, JSON.stringify(heatmap.value));
      assert.equal(
        heatmap.value.classes.filter((item: { kind: string }) => item.kind === "V").length,
        studentRule.planned,
      );
      assert(heatmap.value.weeks.length > 0);
      assert(heatmap.value.classes.some(
        (item: { id: number; status: string | null }) =>
          item.id === classId && item.status === "present",
      ));
      assert.equal((await api(heatmapPath, { cookie: admin })).status, 200);
      assert.equal((await api(heatmapPath)).status, 401);
      assert.equal((await api(heatmapPath, { cookie: student })).status, 403);
      assert.equal((await api(
        heatmapPath.replace(`subjectId=${subjectId}`, `subjectId=${other.id}`),
        { cookie: assistant },
      )).status, 403);
      assert.equal((await api(
        heatmapPath.replace(encodeURIComponent(futureYear), "2035%2F36"),
        { cookie: moderator },
      )).status, 403);
      assert.equal((await api(
        heatmapPath.replace(`studentId=${studentId}`, "studentId=-1"),
        { cookie: admin },
      )).status, 400);
      const noGroup = await api(`${heatmapPath}&group=NO-SUCH-GROUP`, {
        cookie: assistant,
      });
      assert.equal(noGroup.status, 200);
      assert.deepEqual(noGroup.value.classes, []);
      const allHeatmapsPath = heatmapPath.replace(`&studentId=${studentId}`, "");
      const allHeatmaps = await api(allHeatmapsPath, { cookie: assistant });
      assert.equal(allHeatmaps.status, 200);
      assert.deepEqual(
        allHeatmaps.value.classes.filter(
          (item: { student_id: number }) => item.student_id === studentId,
        ),
        heatmap.value.classes,
      );
      assert.equal((await api(allHeatmapsPath)).status, 401);
      assert.equal((await api(allHeatmapsPath, { cookie: student })).status, 403);
      assert.equal((await api(
        allHeatmapsPath.replace(`subjectId=${subjectId}`, `subjectId=${other.id}`),
        { cookie: assistant },
      )).status, 403);
      assert.equal(
        (
          await api("/organization/rules", {
            method: "PATCH",
            cookie: moderator,
            data: { ...ruleData, minimumV: 20 },
          })
        ).status,
        200,
      );
      const changedRule = (
        await api(statsPath, { cookie: assistant })
      ).value.find((item: { kind: string }) => item.kind === "V");
      assert.equal(
        changedRule.students.find(
          (item: { id: number }) => item.id === studentId,
        ).meetsMinimum,
        true,
      );
      const history = await api("/history", { cookie: student });
      assert.equal(history.status, 200, JSON.stringify(history.value));
      assert.equal(
        history.value.find(
          (item: { academic_year: string }) =>
            item.academic_year === futureYear,
        ).exercises.required,
        1,
      );
      assert.deepEqual(
        database
          .prepare(
            "SELECT * FROM attendance WHERE class_id = ? ORDER BY student_id",
          )
          .all(classId),
        beforeEvidence,
      );
      assert.deepEqual(
        database
          .prepare(
            "SELECT * FROM attendance_changes WHERE class_id = ? ORDER BY id",
          )
          .all(classId),
        beforeAudit,
      );
      assert.equal(
        database
          .prepare(
            "SELECT minimum_percent_v FROM subject_rules WHERE subject_id = ? AND academic_year = ?",
          )
          .get(subjectId, winter.year)?.minimum_percent_v ?? null,
        null,
      );
      // A historical instance attached to a recurring slot must survive editing and removal.
      database
        .prepare("UPDATE classes SET weekly_slot_id = ? WHERE id = ?")
        .run(slot.value.id, classId);
      const editedSlot = await api("/organization/slots", {
        method: "POST",
        cookie: moderator,
        data: {
          ...slotData,
          id: slot.value.id,
          start: "14:15",
          room: "Org edited",
        },
      });
      assert.equal(
        editedSlot.value.saved,
        true,
        JSON.stringify(editedSlot.value),
      );
      assert.deepEqual(
        database
          .prepare(
            "SELECT * FROM attendance WHERE class_id = ? ORDER BY student_id",
          )
          .all(classId),
        beforeEvidence,
      );
      assert.equal(
        (
          await api("/organization/slots", {
            method: "DELETE",
            cookie: assistant,
            data: { ...context, id: slot.value.id },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api("/organization/slots", {
            method: "DELETE",
            cookie: admin,
            data: { ...context, id: slot.value.id },
          })
        ).status,
        200,
      );
      assert.deepEqual(
        database
          .prepare(
            "SELECT * FROM attendance WHERE class_id = ? ORDER BY student_id",
          )
          .all(classId),
        beforeEvidence,
      );
      assert.equal(
        (
          await api(`/admin/students/${studentId}/group`, {
            method: "PATCH",
            cookie: admin,
            data: { group: "C5", academicYear: winter.year },
          })
        ).status,
        200,
      );
      assert.deepEqual(
        database
          .prepare(
            "SELECT * FROM attendance WHERE class_id = ? ORDER BY student_id",
          )
          .all(classId),
        beforeEvidence,
      );
      assert.deepEqual(
        database
          .prepare(
            "SELECT * FROM attendance_changes WHERE class_id = ? ORDER BY id",
          )
          .all(classId),
        beforeAudit,
      );
      const holiday = localDate(
        new Date(Date.parse(`${from}T12:00:00Z`) + 86_400_000),
      );
      assert.equal(
        (
          await api("/calendar", {
            method: "POST",
            cookie: admin,
            data: { date: holiday, name: "Test dan" },
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await api("/calendar", {
            method: "DELETE",
            cookie: admin,
            data: { date: holiday },
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await api("/organization/team", {
            method: "DELETE",
            cookie: moderator,
            data: teamData,
          })
        ).status,
        200,
      );
      assert.equal((await api(url, { cookie: assistant })).status, 403);
      assert.equal(
        Number(
          database
            .prepare(
              `SELECT count(*) AS n FROM classes c JOIN subjects s ON s.id = c.subject_id
       WHERE s.name = 'Teorija sistema' AND c.end_at - c.start_at = 2700000`,
            )
            .get()?.n,
        ),
        0,
      );
      database
        .prepare("UPDATE classes SET cancelled = 1, end_at = ? WHERE id = ?")
        .run(Date.now() + 60_000, classId);
      assert.equal(
        (await api(qrUrl, { method: "POST", cookie: moderator })).status,
        409,
      );
      assert.equal(
        (
          await api(url, {
            method: "POST",
            cookie: student,
            data: { token: currentToken },
          })
        ).status,
        409,
      );
      // Explicit subject/year/type assignments work even without a timetable catalogue.
      const customSubjectId = Number(
        database
          .prepare(
            "INSERT INTO subjects (name) VALUES ('Test grupa po tipu') RETURNING id",
          )
          .get()?.id,
      );
      database
        .prepare("INSERT INTO enrollments VALUES (?, ?, ?, 'Test grupe')")
        .run(studentId, customSubjectId, futureYear);
      database
        .prepare("INSERT INTO enrollment_groups VALUES (?, ?, ?, 'P', 'C4')")
        .run(studentId, customSubjectId, futureYear);
      database
        .prepare("INSERT INTO enrollment_groups VALUES (?, ?, ?, 'V', 'C5')")
        .run(studentId, customSubjectId, futureYear);
      database
        .prepare("INSERT INTO moderators VALUES (?, ?, ?, 1)")
        .run(moderatorId, customSubjectId, futureYear);
      const customPath = `/classes/groups?subject=${customSubjectId}&academicYear=${encodeURIComponent(futureYear)}`;
      const customOptions = (await api(customPath, { cookie: admin })).value
        .groups;
      assert.deepEqual(
        customOptions.map((group: { code: string; kinds: string[] }) => ({
          code: group.code,
          kinds: group.kinds,
        })),
        [
          { code: "C4", kinds: ["P"] },
          { code: "C5", kinds: ["V"] },
        ],
      );
      assert.deepEqual(
        (
          await api(
            `/classes/groups?subject=${customSubjectId}&academicYear=2035/36`,
            { cookie: admin },
          )
        ).value.groups,
        [],
      );
      assert.equal(
        (
          await api("/organization/slots", {
            method: "POST",
            cookie: admin,
            data: {
              ...slotData,
              subjectId: customSubjectId,
              kind: "P",
              groups: ["C5"],
            },
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await api("/organization/slots", {
            method: "POST",
            cookie: admin,
            data: {
              ...slotData,
              subjectId: customSubjectId,
              kind: "V",
              groups: ["C4"],
            },
          })
        ).status,
        400,
      );
      const customSlot = await api("/organization/slots", {
        method: "POST",
        cookie: admin,
        data: {
          ...slotData,
          subjectId: customSubjectId,
          kind: "P",
          groups: ["C4"],
          start: "20:00",
          room: "Test grupe",
        },
      });
      assert.equal(
        customSlot.value.saved,
        true,
        JSON.stringify(customSlot.value),
      );
      assert.equal(
        (
          await api("/organization/slots", {
            method: "DELETE",
            cookie: admin,
            data: {
              subjectId: customSubjectId,
              academicYear: futureYear,
              id: customSlot.value.id,
            },
          })
        ).status,
        200,
      );
      // An administrator moves only subjects whose timetable lists the new group, never past attendance.
      database
        .prepare(
          "INSERT OR IGNORE INTO enrollments VALUES (?, ?, ?, 'Test drugog predmeta')",
        )
        .run(studentId, other.id, futureYear);
      for (const [course, groupCode] of [
        [subjectId, "C1"],
        [other.id, "C2"],
      ] as const)
        for (const kind of ["P", "V"]) {
          database
            .prepare(
              `INSERT INTO enrollment_groups VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(student_id, subject_id, academic_year, kind) DO UPDATE SET group_code = excluded.group_code`,
            )
            .run(studentId, course, futureYear, kind, groupCode);
        }
      const newClass = (course: number, groupCode: string, offset: number) => {
        const start = Date.now() + offset * 86_400_000;
        const id = Number(
          database
            .prepare(
              `INSERT INTO classes (subject_id, academic_year, kind, date, start_at, end_at, room)
         VALUES (?, ?, 'V', ?, ?, ?, 'Grupe test') RETURNING id`,
            )
            .get(course, futureYear, date, start, start + 6_300_000)?.id,
        );
        database
          .prepare("INSERT INTO class_groups VALUES (?, ?)")
          .run(id, groupCode);
        return id;
      };
      const movedClass = newClass(subjectId, "C3", 4);
      const otherClass = newClass(other.id, "C2", 5);
      database
        .prepare(
          "INSERT INTO attendance (class_id, student_id, group_code) VALUES (?, ?, 'C2')",
        )
        .run(otherClass, studentId);
      const otherBefore = database
        .prepare(
          "SELECT * FROM attendance WHERE class_id = ? AND student_id = ?",
        )
        .get(otherClass, studentId);
      const historicalBeforeMove = database
        .prepare(
          "SELECT * FROM attendance WHERE class_id = ? ORDER BY student_id",
        )
        .all(classId);
      const move = await api(`/admin/students/${studentId}/group`, {
        method: "PATCH",
        cookie: admin,
        data: { group: "C3", academicYear: futureYear },
      });
      assert.equal(move.status, 200, JSON.stringify(move.value));
      const groupOf = (course: number, kind: string) =>
        database
          .prepare(
            `SELECT group_code FROM enrollment_groups
       WHERE student_id = ? AND subject_id = ? AND academic_year = ? AND kind = ?`,
          )
          .get(studentId, course, futureYear, kind)?.group_code;
      assert.equal(groupOf(subjectId, "V"), "C3");
      assert.equal(groupOf(other.id, "V"), "C2");
      assert.equal(
        database
          .prepare(
            "SELECT group_code FROM attendance WHERE class_id = ? AND student_id = ?",
          )
          .get(movedClass, studentId)?.group_code,
        "C3",
      );
      assert.deepEqual(
        database
          .prepare(
            "SELECT * FROM attendance WHERE class_id = ? AND student_id = ?",
          )
          .get(otherClass, studentId),
        otherBefore,
      );
      assert.deepEqual(
        database
          .prepare(
            "SELECT * FROM attendance WHERE class_id = ? ORDER BY student_id",
          )
          .all(classId),
        historicalBeforeMove,
      );
      assert.equal(
        (
          await api(`/admin/students/${studentId}/group`, {
            method: "PATCH",
            cookie: admin,
            data: { group: "D1", academicYear: futureYear },
          })
        ).status,
        409,
      );
      const ownGroups = (await api("/me", { cookie: student })).value.groups;
      assert(
        ownGroups.some(
          (group: { academic_year: string; group_code: string }) =>
            group.academic_year === futureYear && group.group_code === "C3",
        ),
      );
      assert.equal(
        (await api("/auth/logout", { method: "POST", cookie: student })).status,
        200,
      );
      assert.equal((await api("/me", { cookie: student })).status, 401);
      // Test passwords are an explicit seed operation, not a weaker activation policy.
      const seedData = join(directory, "seed-data");
      mkdirSync(seedData);
      writeFileSync(
        join(seedData, "nastavnici.csv"),
        `id_nastavnika,ime,prezime,sifra_katedre,email,zvanje
TEST-STAFF,Test,Nastavnik,MVP-K15,test-staff@example.com,Redovni profesor
`,
      );
      writeFileSync(
        join(seedData, "predmeti.csv"),
        "sifra_predmeta,naziv_u_rasporedu\n",
      );
      writeFileSync(
        join(seedData, "moderatori.csv"),
        "id_nastavnika,sifra_predmeta,skolska_godina\n",
      );
      writeFileSync(
        join(seedData, "studenti.csv"),
        "broj_indeksa,ime,prezime,smer\n",
      );
      writeFileSync(
        join(seedData, "upisani_predmeti.csv"),
        "broj_indeksa,sifra_predmeta,skolska_godina,izvor\n",
      );
      writeFileSync(
        join(seedData, "nastavni_plan.csv"),
        "program,godina_studija,sifra_predmeta\n",
      );
      execFileSync(process.execPath, ["scripts/seed.ts", "--test-passwords"], {
        env: { ...env, SEED_DATA_DIR: seedData, SEED_ASSIGNMENTS_REPORT: "" },
        stdio: "pipe",
      });
      const testAdmin = await api("/auth/login", {
        method: "POST",
        data: { username: "admin", password: "admin" },
      });
      assert.equal(testAdmin.status, 200);
      assert.equal(
        (
          await api("/auth/login", {
            method: "POST",
            data: { username: "student", password: "student" },
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await api("/auth/login", {
            method: "POST",
            data: { username: "moderator", password: "moderator" },
          })
        ).status,
        200,
      );
      const testStaff = await api("/auth/login", {
        method: "POST",
        data: { username: "testnastavnik1", password: "moderator" },
      });
      assert.equal(testStaff.status, 200);
      assert.equal(
        (
          await api(`/organization?academicYear=${winter.year}`, {
            cookie: testStaff.cookie,
          })
        ).status,
        403,
      );
      assert.equal((await api("/me", { cookie: admin })).status, 401);
      const reactivation = execFileSync(
        process.execPath,
        ["scripts/reactivate-user.ts", "testnastavnik1"],
        { env, encoding: "utf8" },
      );
      const activationCode = /^testnastavnik1: (\S+)$/m.exec(reactivation)?.[1];
      assert(activationCode);
      assert.equal(
        (await api("/me", { cookie: testStaff.cookie })).status,
        401,
      );
      assert.equal(
        (await api("/me", { cookie: testAdmin.cookie })).status,
        200,
      );
      assert.equal(
        (
          await api("/auth/login", {
            method: "POST",
            data: { username: "testnastavnik1", password: "moderator" },
          })
        ).status,
        401,
      );
      assert.equal(
        (
          await api("/auth/login", {
            method: "POST",
            data: { username: "testnastavnik1", password: activationCode },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await api("/auth/register", {
            method: "POST",
            data: {
              username: "testnastavnik1",
              password: activationCode,
              newPassword: "moderator",
            },
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await api("/auth/register", {
            method: "POST",
            data: {
              username: "testnastavnik1",
              password: activationCode,
              newPassword: "staff-test-password",
            },
          })
        ).status,
        200,
      );
    } finally {
      const exit = once(server, "exit");
      server.kill();
      await exit;
      database.close();
      rmSync(directory, { recursive: true, force: true });
    }
  },
);
