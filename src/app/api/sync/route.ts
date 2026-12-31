import { requireApiUser } from "@/lib/auth";
import { calendarStatus } from "@/lib/calendar";
import { json, readJson } from "@/lib/http";
import { runStudioSync } from "@/lib/studio-sync";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const body = await readJson<{ force?: boolean; fullSquare?: boolean }>(request).catch(() => ({
    force: true,
    fullSquare: true,
  }));
  const force = body.force !== false;
  const result = await runStudioSync({ force, fullSquare: force || Boolean(body.fullSquare) });
  return json({ ...result, status: await calendarStatus() });
}
