import { requireApiUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { receiptFileName, sniffReceiptImage } from "@/lib/receipt";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const rows = await sql<{ receipt_bytes: Buffer | Uint8Array | null }>(
    "select receipt_bytes from expenses where id = $1",
    [id],
  );
  const row = rows[0];
  if (!row?.receipt_bytes) return new Response("Not found", { status: 404 });
  const bytes = Buffer.isBuffer(row.receipt_bytes)
    ? row.receipt_bytes
    : Buffer.from(row.receipt_bytes);
  const type = sniffReceiptImage(bytes);
  if (!type) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": type,
      "content-disposition": `attachment; filename="${receiptFileName(type)}"`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
      "cache-control": "private, no-store",
    },
  });
}
