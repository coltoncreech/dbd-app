import { requireApiUser } from "@/lib/auth";
import { json, readJson } from "@/lib/http";
import { listPersonalCalendars, savePersonalChoices } from "@/lib/personal";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  return json(await listPersonalCalendars());
}

export async function PATCH(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const body = await readJson<{ selectedIds?: string[]; showTitles?: boolean }>(request);
  await savePersonalChoices(body.selectedIds ?? [], body.showTitles !== false);
  return json(await listPersonalCalendars());
}
