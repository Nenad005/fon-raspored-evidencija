import { defineConfig } from "prisma/config";
import { databaseUrl } from "./lib/database-path.ts";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: { url: databaseUrl },
});
