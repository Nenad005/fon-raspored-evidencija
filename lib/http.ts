import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { cache } from "react";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "./prisma";

function configuredOrigin(value: string) {
  const url = URL.parse(value);
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    url.pathname !== "/" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "Adrese u APP_PUBLIC_ORIGIN i APP_ALLOWED_ORIGINS moraju biti HTTP(S) adrese bez putanje.",
    );
  }
  return url;
}

const publicOrigin = process.env.APP_PUBLIC_ORIGIN?.trim();
const primaryOrigin = publicOrigin ? configuredOrigin(publicOrigin) : undefined;
const allowedOrigins = new Map<string, URL>();
for (const value of (process.env.APP_ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean)) {
  const url = configuredOrigin(value);
  allowedOrigins.set(url.origin, url);
}
if (primaryOrigin) allowedOrigins.set(primaryOrigin.origin, primaryOrigin);

function requestOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const direct = URL.parse(
    `${request.nextUrl.protocol}//${request.headers.get("host") ?? ""}`,
  );
  if (origin !== null) {
    return (
      allowedOrigins.get(origin) ??
      (!primaryOrigin && origin === direct?.origin ? direct : undefined)
    );
  }
  if (direct && allowedOrigins.has(direct.origin)) return direct;
  return primaryOrigin ?? direct;
}

export type Role = "student" | "admin" | "moderator";
export type User = {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  role: Role;
  department: string | null;
  can_organize?: boolean;
  program?: string | null;
  groups?: { academic_year: string; group_code: string }[];
};

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const fail = (status: number, message: string): never => {
  throw new HttpError(status, message);
};

async function sessionUser(token: string | undefined) {
  if (!token) return null;
  const session = await prisma.authSession.findFirst({
    where: { token, expires_at: { gt: BigInt(Date.now()) } },
    select: {
      user: {
        select: {
          id: true,
          username: true,
          first_name: true,
          last_name: true,
          email: true,
          role: true,
          department: true,
          program: true,
        },
      },
    },
  });
  return session ? { ...session.user, role: session.user.role as Role } : null;
}

export function currentUser(request: NextRequest) {
  return sessionUser(request.cookies.get("fon_session")?.value);
}

export async function professorYear(user: User) {
  if (user.role !== "moderator") return;
  const assignment = await prisma.teachingAssignment.findFirst({
    where: { user_id: user.id, profesor: true },
    orderBy: { academic_year: "desc" },
    select: { academic_year: true },
  });
  return assignment?.academic_year;
}

export const pageUser = cache(async () => {
  const user = await sessionUser((await cookies()).get("fon_session")?.value);
  return user
    ? { role: user.role, professorYear: await professorYear(user) }
    : null;
});

export async function requireUser(
  request: NextRequest,
  ...roles: Role[]
): Promise<User> {
  const user = await currentUser(request);
  if (!user) return fail(401, "Potrebno je da se prijaviš.");
  if (roles.length && !roles.includes(user.role))
    return fail(403, "Nemaš dozvolu za ovu akciju.");
  return user;
}

export function ok(value: unknown, status = 200) {
  return new NextResponse(
    JSON.stringify(value, (_, field) =>
      typeof field === "bigint" ? Number(field) : field,
    ),
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json",
      },
    },
  );
}

export async function sessionResponse(request: NextRequest, id?: number) {
  const response = ok({ ok: true });
  const token = id === undefined ? "" : randomBytes(32).toString("base64url");
  const maxAge = id === undefined ? 0 : 60 * 60 * 24 * 7;
  if (id !== undefined) {
    const now = Date.now();
    await prisma.$transaction([
      prisma.authSession.deleteMany({
        where: { expires_at: { lte: BigInt(now) } },
      }),
      prisma.authSession.create({
        data: { token, user_id: id, expires_at: BigInt(now + maxAge * 1000) },
      }),
    ]);
  }
  response.cookies.set("fon_session", token, {
    maxAge,
    secure: requestOrigin(request)?.protocol === "https:",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
  return response;
}

export async function body<T>(
  request: NextRequest,
  schema: z.ZodType<T>,
): Promise<T> {
  const value: unknown = await request
    .json()
    .catch(() => fail(400, "Telo zahteva mora biti JSON."));
  return schema.parse(value);
}

export function api<T extends unknown[]>(
  handler: (request: NextRequest, ...args: T) => unknown,
) {
  return async (request: NextRequest, ...args: T) => {
    try {
      if (!["GET", "HEAD"].includes(request.method)) {
        if (request.headers.has("origin") && !requestOrigin(request)) {
          fail(403, "Zahtev sa drugog sajta nije dozvoljen.");
        }
        if (
          !request.headers.get("content-type")?.startsWith("application/json")
        ) {
          fail(415, "Zahtev mora biti application/json.");
        }
      }
      const result = await handler(request, ...args);
      return result instanceof Response ? result : ok(result);
    } catch (error) {
      if (error instanceof HttpError)
        return ok({ error: error.message }, error.status);
      if (error instanceof z.ZodError)
        return ok({ error: "Proveri uneta polja." }, 400);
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
