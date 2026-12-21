import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { databasePath } from "./database-path.ts";

mkdirSync(dirname(databasePath), { recursive: true });
export const db = new Database(databasePath, { timeout: 5000 });
db.pragma("foreign_keys = ON");

export function transaction<T>(operation: () => T): T {
  return db.transaction(operation).immediate();
}

transaction(() => {
  db.exec(
    "CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY) STRICT",
  );
  for (const name of readdirSync("db")
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    if (db.prepare("SELECT 1 FROM migrations WHERE name = ?").get(name))
      continue;
    db.exec(readFileSync(`db/${name}`, "utf8"));
    db.prepare("INSERT INTO migrations VALUES (?)").run(name);
  }
});

type SQLInputValue = string | number | bigint | Buffer | null;
export const all = <T>(sql: string, ...values: SQLInputValue[]) =>
  db.prepare<SQLInputValue[], T>(sql).all(...values);
export const get = <T>(sql: string, ...values: SQLInputValue[]) =>
  db.prepare<SQLInputValue[], T>(sql).get(...values);
export const run = (sql: string, ...values: SQLInputValue[]) =>
  db.prepare(sql).run(...values);

export function assignStudent(studentId: number) {
  run(
    `INSERT OR IGNORE INTO attendance (class_id, student_id, group_code)
    SELECT class_id, student_id, group_code FROM class_members
    WHERE student_id = ?`,
    studentId,
  );
}
