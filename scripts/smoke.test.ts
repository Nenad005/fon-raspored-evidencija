import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { academicYear, localDate, winter } from "../lib/dates.ts";

test("aktivacija, uloge, zakazivanje i ispravka evidencije", { timeout: 30_000 }, async () => {
  const directory = mkdtempSync(join(tmpdir(), "fon-smoke-"));
  const env = { ...process.env, APP_DB: join(directory, "test.sqlite") };
  const portProbe = createServer().listen(0, "127.0.0.1");
  await once(portProbe, "listening");
  const address = portProbe.address();
  assert(address && typeof address === "object");
  const port = address.port;
  await new Promise<void>((resolve) => portProbe.close(() => resolve()));
  const base = `http://127.0.0.1:${port}`;
  const browserOrigin = process.env.APP_PUBLIC_ORIGIN || base;
  const seed = execFileSync(process.execPath, ["scripts/seed.ts"], { env, encoding: "utf8" });
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start",
    "--hostname", "127.0.0.1", "--port", String(port)], { env, stdio: "ignore" });
  const database = new DatabaseSync(env.APP_DB);

  async function api(path: string, { method = "GET", cookie, data, origin = browserOrigin }: {
    method?: string; cookie?: string; data?: Record<string, unknown>; origin?: string;
  } = {}) {
    const response = await fetch(`${base}/api${path}`, {
      method,
      headers: { ...(cookie ? { cookie } : {}),
        ...(method === "GET" ? {} : { "Content-Type": "application/json", Origin: origin }) },
      body: method === "GET" ? undefined : JSON.stringify(data ?? {}),
    });
    return {
      status: response.status, value: await response.json(),
      cookie: response.headers.get("set-cookie")?.split(";")[0],
      secureCookie: /;\s*Secure(?:;|$)/i.test(response.headers.get("set-cookie") ?? ""),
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
      const password = new RegExp(`^${username}: (\\S+)$`, "m").exec(seed)?.[1];
      assert(password);
      const result = await api("/auth/register", {
        method: "POST", data: { username, password, newPassword: `${username}-test-password` },
      });
      assert.equal(result.status, 200);
      assert(result.cookie);
      assert.equal(result.secureCookie, new URL(browserOrigin).protocol === "https:");
      return result.cookie;
    }

    assert.equal((await api("/me")).status, 401);
    const anonymous = await api("/me?optional");
    assert.equal(anonymous.status, 200);
    assert.equal(anonymous.value, null);
    const admin = await activate("admin");
    const student = await activate("student");
    const moderator = await activate("moderator");
    for (const entry of (process.env.APP_ALLOWED_ORIGINS ?? "").split(",").map((entry) => entry.trim()).filter(Boolean)) {
      const origin = new URL(entry);
      const login = await api("/auth/login", {
        method: "POST", origin: origin.origin, data: { username: "student", password: "student-test-password" },
      });
      assert.equal(login.status, 200);
      assert.ok(login.cookie);
      assert.equal(login.secureCookie, origin.protocol === "https:");
    }
    const wrongScheme = new URL(browserOrigin);
    wrongScheme.protocol = wrongScheme.protocol === "https:" ? "http:" : "https:";
    assert.equal((await api("/me", {
      method: "PATCH", cookie: student, origin: wrongScheme.origin, data: { email: "test@example.com" },
    })).status, 403);
    const calendar = await api("/calendar?year=2026", { cookie: student });
    assert.equal(calendar.status, 200);
    const calendarDays = new Map<string, { name: string; activity: string }>(
      calendar.value.map((day: { date: string }) => [day.date, day]),
    );
    assert.equal(calendarDays.get("2026-01-12")?.activity, "teaching");
    assert.equal(calendarDays.get("2026-02-18")?.name, "Januarski ispitni rok");
    assert.equal(calendarDays.get("2026-02-18")?.activity, "exam");
    assert.equal(calendarDays.get("2026-02-07")?.activity, "midterm");
    const options = await api("/admin/options", { cookie: admin });
    const subjectId = options.value.subjects.find((subject: { name: string }) => subject.name === "Projektovanje softvera").id;
    const studentId = (await api("/me", { cookie: student })).value.id;
    const moderatorId = (await api("/me", { cookie: moderator })).value.id;
    const other = options.value.subjects.find((subject: { department: string | null }) => subject.department &&
      subject.department !== options.value.moderators[0].department);
    assert.equal((await api("/admin/moderators", {
      method: "POST", cookie: admin, data: { userId: moderatorId, subjectId: other.id },
    })).status, 409);
    assert.equal((await api(`/schedule?subject=${other.id}&from=${winter.from}&to=${winter.to}`, { cookie: moderator })).status, 403);
    assert.equal((await api("/admin/options", { cookie: student })).status, 403);

    const date = localDate(new Date(Date.now() + 730 * 86_400_000));
    database.prepare("INSERT INTO enrollments VALUES (?, ?, ?, 'Test')").run(studentId, subjectId, academicYear(date));
    const fields = { subjectId, date, groups: ["C4"], kind: "V", start: "10:00", end: "12:00", room: "Demo" };
    const submissions = await Promise.all([
      api("/classes", { method: "POST", cookie: admin, data: fields }),
      api("/classes", { method: "POST", cookie: admin, data: fields }),
    ]);
    assert.deepEqual(submissions.map((result) => result.status).sort(), [201, 409], JSON.stringify(submissions));
    const created = submissions.find((result) => result.status === 201)!;
    const classId = created.value.id;
    const url = `/classes/${classId}/attendance`;
    assert.equal((await api(url, { method: "POST", cookie: student })).status, 409);
    database.prepare("UPDATE classes SET start_at = ?, end_at = ? WHERE id = ?")
      .run(Date.now() - 60_000, Date.now() + 60_000, classId);
    assert.equal((await api(url, { method: "POST", cookie: student })).value.status, "present");
    assert.equal((await api(url, { method: "POST", cookie: student })).value.status, "present");
    database.prepare("UPDATE classes SET end_at = ? WHERE id = ?").run(Date.now() - 1_000, classId);
    const correction = { studentId, status: "absent", reason: "Ispravka na vežbama" };
    assert.equal((await api(url, { method: "PATCH", cookie: student, data: correction })).status, 403);
    assert.equal((await api(url, { method: "PATCH", cookie: moderator, data: correction })).status, 200);
    assert.equal((await api(url, { cookie: moderator })).value[0].status, "absent");
    assert.equal(database.prepare("SELECT previous FROM attendance_changes WHERE class_id = ?").get(classId)?.previous, "present");
    const stats = await api(`/statistics?from=${date}&to=${date}&group=C4`, { cookie: admin });
    assert.equal(stats.value[0].absent, 1);
    assert.equal((await api("/auth/logout", { method: "POST", cookie: student })).status, 200);
    assert.equal((await api("/me", { cookie: student })).status, 401);
  } finally {
    const exit = once(server, "exit");
    server.kill();
    await exit;
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
