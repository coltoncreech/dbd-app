import { requireApiUser } from "@/lib/auth";
import { json } from "@/lib/http";
import {
  importHistoricalSheet,
  importSquareAppointments,
  importSquareClients,
  importSquareServices,
} from "@/lib/imports";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const form = await request.formData();
  const kind = String(form.get("kind") || "");
  const file = form.get("file");
  if (!(file instanceof File)) return json({ error: "CSV file is required" }, 400);
  if (file.size > 2_000_000) return json({ error: "CSV must be under 2 MB" }, 400);
  const text = await file.text();
  let summary = "";
  if (kind === "square_clients") summary = await importSquareClients(text);
  else if (kind === "square_services") summary = await importSquareServices(text);
  else if (kind === "square_appointments") summary = await importSquareAppointments(text);
  else if (kind === "historical") summary = await importHistoricalSheet(text);
  else if (kind === "historical_income") summary = await importHistoricalSheet(text, "income");
  else if (kind === "historical_expense") summary = await importHistoricalSheet(text, "expense");
  else return json({ error: "Unknown import type" }, 400);
  return json({ summary });
}
