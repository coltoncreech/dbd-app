import { json } from "@/lib/http";
import { googleConfigured } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  return json({
    googleConfigured: googleConfigured(),
    demoAvailable: !googleConfigured(),
  });
}
