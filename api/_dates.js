// Claim dates/times are stored as plain Manila local values, so "today" must be
// computed for Asia/Manila and not from the server's (UTC) clock.
export function manilaToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

// A reservation is "missed" when it is still Reserved after its claim date is over.
export function isMissed(status, date, today = manilaToday()) {
  return status === "Reserved" && String(date).slice(0, 10) < today;
}
