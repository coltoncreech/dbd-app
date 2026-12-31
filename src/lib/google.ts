import { appUrl } from "./public-origin";

export const STUDIO_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
export const CALENDAR_LIST_SCOPE = "https://www.googleapis.com/auth/calendar.calendarlist.readonly";
export const CALENDAR_EVENTS_READ_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";

export const PERSONAL_READ_SCOPES = [CALENDAR_LIST_SCOPE, CALENDAR_EVENTS_READ_SCOPE] as const;

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "profile",
  STUDIO_CALENDAR_SCOPE,
  CALENDAR_LIST_SCOPE,
  CALENDAR_EVENTS_READ_SCOPE,
] as const;

export function googleRedirectUri(request: Request): string {
  const configured = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (configured) return configured;
  return appUrl(request, "/api/auth/callback");
}

export function hasPersonalReadScopes(granted: string | null | undefined): boolean {
  const scopes = new Set((granted ?? "").split(/\s+/).filter(Boolean));
  return PERSONAL_READ_SCOPES.every((scope) => scopes.has(scope));
}
