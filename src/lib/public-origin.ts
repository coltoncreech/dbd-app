export const PUBLISHED_ORIGIN = "https://done-by-darcee.apps.grok.bot";

/** Public origin of this app. Published hosts must not use the provider request URL. */
export function appOrigin(request: Request): string {
  const configured = process.env.APP_ORIGIN?.trim().replace(/\/$/, "");
  if (configured) return configured;
  if (process.env.CURSOR_APP_ID?.trim()) return PUBLISHED_ORIGIN;
  return new URL(request.url).origin;
}

export function appUrl(request: Request, path: string): string {
  return new URL(path, `${appOrigin(request)}/`).toString();
}
