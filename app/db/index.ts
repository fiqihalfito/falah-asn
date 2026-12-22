import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { relations } from "./relations";

const connectionString =
  process.env.DATABASE_URL ?? "postgres://fiqih:fiqih@localhost:5402/falah_asn";

const client = new SQL(connectionString);

export const db = drizzle({ client, relations });
export { client as sqlClient };
