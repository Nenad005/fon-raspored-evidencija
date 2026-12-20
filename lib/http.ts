import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { get, run } from "./db.ts";

export type Role = "student" | "admin" | "moderator";
export type User = {
  id: number; username: string; first_name: string; last_name: string; email: string;
  role: Role; group_code: string | null; department: string | null;
};

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const fail = (status: number, message: string): never => {
  throw new HttpError(status, message);
};

export function requireUser(request: NextRequest, ...roles: Role[]) {
  const token = request.cookies.get("fon_session")?.value ?? "";
  const user = get<User>(`SELECT u.id, username, first_name, last_name, email, role, group_code, department
    FROM users u JOIN auth_sessions a ON a.user_id = u.id WHERE a.token = ? AND a.expires_at > ?`, token, Date.now());
  if (!user) return fail(401, "Potrebno je da se prijaviš.");
  if (roles.length && !roles.includes(user.role)) return fail(403, "Nemaš dozvolu za ovu akciju.");
  return user;
}

export function ok(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

export function sessionResponse(request: NextRequest, id?: number) {
  const response = ok({ ok: true });
  const token = id === undefined ? "" : randomBytes(32).toString("base64url");
  const maxAge = id === undefined ? 0 : 60 * 60 * 24 * 7;
  if (id !== undefined) {
    run("DELETE FROM auth_sessions WHERE expires_at <= ?", Date.now());
    run("INSERT INTO auth_sessions VALUES (?, ?, ?)", token, id, Date.now() + maxAge * 1000);
  }
  response.cookies.set("fon_session", token, {
    maxAge, secure: request.nextUrl.protocol === "https:", httpOnly: true, sameSite: "lax", path: "/",
  });
  return response;
}

export async function body<T>(request: NextRequest, schema: z.ZodType<T>): Promise<T> {
  const value: unknown = await request.json().catch(() => fail(400, "Telo zahteva mora biti JSON."));
  return schema.parse(value);
}

export function api<T extends unknown[]>(handler: (request: NextRequest, ...args: T) => unknown) {
  return async (request: NextRequest, ...args: T) => {
    try {
      if (!["GET", "HEAD"].includes(request.method)) {
        const origin = request.headers.get("origin");
        if (origin && new URL(origin).host !== request.headers.get("host")) {
          fail(403, "Zahtev sa drugog sajta nije dozvoljen.");
        }
        if (!request.headers.get("content-type")?.startsWith("application/json")) {
          fail(415, "Zahtev mora biti application/json.");
        }
      }
      const result = await handler(request, ...args);
      return result instanceof Response ? result : ok(result);
    } catch (error) {
      if (error instanceof HttpError) return ok({ error: error.message }, error.status);
      if (error instanceof z.ZodError) return ok({ error: "Proveri uneta polja." }, 400);
      console.error(error);
      return ok({ error: "Došlo je do greške na serveru." }, 500);
    }
  };
}

export type IdContext = { params: Promise<{ id: string }> };
export async function routeId(context: IdContext) {
  const { id } = await context.params;
  return z.coerce.number().int().positive().parse(id);
}
