import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { relations } from "./relations";

const connectionString =
  process.env.DATABASE_URL ?? "postgres://fiqih:fiqih@localhost:5402/falah_asn";

const globalForDb = globalThis as typeof globalThis & {
  __falahSqlClient?: SQL;
};

const client =
  globalForDb.__falahSqlClient ??
  new SQL({
    url: connectionString,
    max: 5,
    idleTimeout: 30,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__falahSqlClient = client;
}

export const db = drizzle({ client, relations });
export { client as sqlClient };
