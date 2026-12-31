import { firstName } from "./phone";
import { formatDateLong, formatTimeInTz } from "./tz";

export function renderTemplate(
  template: string,
  vars: {
    clientName: string;
    services: string;
    startAt: Date;
    timeZone: string;
  },
): string {
  return template
    .replaceAll("{first_name}", firstName(vars.clientName) || "there")
    .replaceAll("{client_name}", vars.clientName)
    .replaceAll("{services}", vars.services || "your appointment")
    .replaceAll("{date}", formatDateLong(vars.startAt, vars.timeZone))
    .replaceAll("{time}", formatTimeInTz(vars.startAt, vars.timeZone));
}
