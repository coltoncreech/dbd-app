import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { sql } from "./db";
import { newToken } from "./ids";

async function tokenKey(): Promise<Buffer> {
  const existing = await sql<{ value: string }>(
    "select value from app_secrets where name = $1",
    ["token_key"],
  );
  if (existing[0]?.value) return Buffer.from(existing[0].value, "hex");
  const value = newToken(32);
  await sql(
    `insert into app_secrets (name, value) values ($1, $2)
     on conflict (name) do nothing`,
    ["token_key", value],
  );
  const again = await sql<{ value: string }>(
    "select value from app_secrets where name = $1",
    ["token_key"],
  );
  return Buffer.from(again[0].value, "hex");
}

export async function encryptSecret(plain: string): Promise<string> {
  const key = await tokenKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}.${tag.toString("hex")}.${enc.toString("hex")}`;
}

export async function decryptSecret(packed: string): Promise<string> {
  const [ivHex, tagHex, dataHex] = packed.split(".");
  const key = await tokenKey();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}
