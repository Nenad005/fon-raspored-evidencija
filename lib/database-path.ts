import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const databasePath = resolve(
  process.env.APP_DB || "var/evidencija.sqlite",
);
export const databaseUrl = pathToFileURL(databasePath).href;
