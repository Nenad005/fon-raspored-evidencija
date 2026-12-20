import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { databasePath } from "./database-path.ts";

mkdirSync(dirname(databasePath), { recursive: true });
export const db = new DatabaseSync(databasePath);
db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");

export function transaction<T>(operation: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

transaction(() => {
  db.exec("CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY) STRICT");
  for (const name of readdirSync("db").filter((file) => file.endsWith(".sql")).sort()) {
    if (db.prepare("SELECT 1 FROM migrations WHERE name = ?").get(name)) continue;
    db.exec(readFileSync(`db/${name}`, "utf8"));
    db.prepare("INSERT INTO migrations VALUES (?)").run(name);
  }
});

export const all = <T>(sql: string, ...values: SQLInputValue[]) =>
  db.prepare(sql).all(...values) as T[];
export const get = <T>(sql: string, ...values: SQLInputValue[]) =>
  db.prepare(sql).get(...values) as T | undefined;
export const run = (sql: string, ...values: SQLInputValue[]) =>
  db.prepare(sql).run(...values);

export function assignStudent(studentId: number, now: number, futureOnly = false) {
  run(`INSERT OR IGNORE INTO attendance (class_id, student_id, tracked, group_code)
    SELECT class_id, student_id, start_at >= ?, group_code FROM class_members
    WHERE student_id = ? AND (? = 0 OR start_at > ?)`, now, studentId, Number(futureOnly), now);
}
