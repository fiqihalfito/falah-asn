import { migrate } from "drizzle-orm/bun-sql/migrator";
import { db, sqlClient } from "./index";

async function runMigrations() {
  console.log("Menjalankan migrasi database PostgreSQL...");
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Migrasi selesai dengan sukses.");
}

runMigrations()
  .catch((err) => {
    console.error("Gagal menjalankan migrasi:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await sqlClient.close();
  });
