import pg from "pg";

const url = process.env.DATABASE_URL?.trim() ?? "";
if (url === "") {
  console.log("seed: skipped (no DATABASE_URL; local PGlite seeds on first request)");
  process.exit(0);
}

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL_UNPOOLED?.trim() || url,
});
await client.connect();
try {
  const { rows } = await client.query("select count(*)::int as n from services");
  if ((rows[0]?.n ?? 0) > 0) {
    console.log("seed: already present");
    process.exit(0);
  }
  console.log("seed: empty database; the app will insert sample data on first request");
} finally {
  await client.end();
}
