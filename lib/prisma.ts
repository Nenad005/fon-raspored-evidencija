import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { Prisma, PrismaClient } from "../generated/prisma/client";
import { databasePath } from "./database-path";
import "./db"; // Apply the existing SQL migrations before opening Prisma.

const globalPrisma = globalThis as typeof globalThis & { fonPrisma?: PrismaClient };
export const prisma = globalPrisma.fonPrisma ??= new PrismaClient({
  adapter: new PrismaBetterSqlite3({ url: databasePath, timeout: 3000 }),
});

export { Prisma };
export type Transaction = Prisma.TransactionClient;
