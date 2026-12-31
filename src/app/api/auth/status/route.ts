import { json } from "@/lib/http";
import { googleConfigured } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  return json({
    googleConfigured: googleConfigured(),
    demoAvailable: !googleConfigured(),
  });
}
