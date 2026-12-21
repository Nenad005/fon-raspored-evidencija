import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { Prisma, PrismaClient } from "../generated/prisma/client";
import { databasePath } from "./database-path";
import { db } from "./db";

// Only the migration runner needs a synchronous connection in the web process.
if (db.open) db.close();

const globalPrisma = globalThis as typeof globalThis & {
  fonPrisma?: PrismaClient;
};
export const prisma = (globalPrisma.fonPrisma ??= new PrismaClient({
  adapter: new PrismaBetterSqlite3({ url: databasePath, timeout: 3000 }),
}));

export { Prisma };
export type Transaction = Prisma.TransactionClient;
