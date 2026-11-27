// Opening hours: what owners enter on the form, and "Open now" for visitors.
// Times are "HH:MM" in the business's own time zone. A day that's missing is closed.
// A closing time at or before the opening time runs past midnight (6 PM to 2 AM).

export const DAYS = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
] as const;

export type DayKey = (typeof DAYS)[number]["key"];
export type Hours = Partial<Record<DayKey, [string, string]>>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function hasHours(h: Hours | undefined): h is Hours {
  return !!h && Object.keys(h).length > 0;
}

// Reads hours_mon_open, hours_mon_close… from the form.
export function parseHours(v: (key: string) => string): { hours: Hours; errors: Record<string, string> } {
  const hours: Hours = {};
  const errors: Record<string, string> = {};
  for (const { key, label } of DAYS) {
    const open = v(`hours_${key}_open`);
    const close = v(`hours_${key}_close`);
    if (!open && !close) continue;
    if (errors.hours) break; // report the first problem only
    if (!TIME.test(open) || !TIME.test(close)) errors.hours = `Add both an opening and a closing time for ${label}, or leave both blank if you're closed.`;
    else if (open === close) errors.hours = `${label}'s opening and closing times are the same.`;
    else hours[key] = [open, close];
  }
  return { hours, errors };
}

// "09:00" becomes "9 AM", "17:30" becomes "5:30 PM", "00:00" becomes "midnight".
export function formatTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  if (h === 0 && m === 0) return "midnight";
  if (h === 12 && m === 0) return "noon";
  const hour = h % 12 || 12;
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

const allDay = ([open, close]: [string, string]) => open === "00:00" && (close === "23:59" || close === "00:00");

export function formatRange(day: [string, string]): string {
  return allDay(day) ? "Open 24 hours" : `${formatTime(day[0])} to ${formatTime(day[1])}`;
}

// Each state's main time zone. A few states span two; this picks where most people live.
const STATE_ZONES: Record<string, string> = {
  CT: "America/New_York", DE: "America/New_York", DC: "America/New_York", FL: "America/New_York",
  GA: "America/New_York", IN: "America/Indiana/Indianapolis", KY: "America/New_York", ME: "America/New_York",
  MD: "America/New_York", MA: "America/New_York", MI: "America/Detroit", NH: "America/New_York",
  NJ: "America/New_York", NY: "America/New_York", NC: "America/New_York", OH: "America/New_York",
  PA: "America/New_York", RI: "America/New_York", SC: "America/New_York", VT: "America/New_York",
  VA: "America/New_York", WV: "America/New_York",
  AL: "America/Chicago", AR: "America/Chicago", IL: "America/Chicago", IA: "America/Chicago",
  KS: "America/Chicago", LA: "America/Chicago", MN: "America/Chicago", MS: "America/Chicago",
  MO: "America/Chicago", NE: "America/Chicago", ND: "America/Chicago", OK: "America/Chicago",
  SD: "America/Chicago", TN: "America/Chicago", TX: "America/Chicago", WI: "America/Chicago",
  AZ: "America/Phoenix", CO: "America/Denver", ID: "America/Boise", MT: "America/Denver",
  NM: "America/Denver", UT: "America/Denver", WY: "America/Denver",
  CA: "America/Los_Angeles", NV: "America/Los_Angeles", OR: "America/Los_Angeles", WA: "America/Los_Angeles",
  AK: "America/Anchorage", HI: "Pacific/Honolulu", PR: "America/Puerto_Rico", GU: "Pacific/Guam",
  VI: "America/St_Thomas", AS: "Pacific/Pago_Pago", MP: "Pacific/Saipan",
};

export function zoneForState(state: string): string | undefined {
  return STATE_ZONES[state.toUpperCase()];
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

// Today's day and the time right now, in the business's time zone.
function localNow(zone: string, now: Date): { day: number; mins: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday"));
  return { day, mins: Number(get("hour")) * 60 + Number(get("minute")) };
}

export type OpenStatus = { open: boolean; text: string; today: number };

// "Open now until 5 PM", or "Closed now. Opens tomorrow at 9 AM". Null when we can't
// tell, for example an online shop with no state to take a time zone from.
export function openStatus(hours: Hours | undefined, state: string, now = new Date()): OpenStatus | null {
  const zone = zoneForState(state);
  if (!hasHours(hours) || !zone) return null;
  const { day, mins } = localNow(zone, now);
  if (day < 0) return null;
  const at = (offset: number) => hours[DAYS[(day + offset + 7) % 7].key];

  // Still open from last night?
  const last = at(-1);
  if (last && minutes(last[1]) <= minutes(last[0]) && mins < minutes(last[1])) {
    return { open: true, text: `Open now until ${formatTime(last[1])}`, today: day };
  }
  const todays = at(0);
  if (todays) {
    const [o, c] = todays.map(minutes);
    const overnight = c <= o;
    if (mins >= o && (overnight || mins < c)) {
      if (allDay(todays)) return { open: true, text: "Open 24 hours today", today: day };
      return { open: true, text: `Open now until ${formatTime(todays[1])}`, today: day };
    }
    if (mins < o) return { open: false, text: `Closed now. Opens at ${formatTime(todays[0])}`, today: day };
  }
  for (let i = 1; i <= 7; i++) {
    const next = at(i);
    if (!next) continue;
    const when = i === 1 ? "tomorrow" : DAYS[(day + i) % 7].label;
    return { open: false, text: `Closed now. Opens ${when} at ${formatTime(next[0])}`, today: day };
  }
  return { open: false, text: "Closed now", today: day };
}
