import { json } from "@/lib/http";
import { runStudioSync } from "@/lib/studio-sync";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  const header = request.headers.get("authorization") ?? "";
  if (!secret || header !== `Bearer ${secret}`) {
    return json({ error: "Unauthorized" }, 401);
  }
  const result = await runStudioSync({ force: true, fullSquare: false });
  return json(result);
}

export async function GET(request: Request) {
  return POST(request);
}
