// Builds a "quick add" Google Calendar link - no OAuth, no API keys, no
// account linking. Opening it lets the person add the event to whichever
// Google account is already signed in on their browser; nothing on our side
// stores or touches any Google account.
//
// Made a timed event (default 10:00-10:30 AM, India time) rather than an
// all-day event - Google only applies its automatic "10 minutes before"
// reminder to timed events. An all-day event's reminder depends on each
// person's own, inconsistent "all-day event notification" setting, which is
// often off entirely, so it can't be relied on to actually remind anyone.
export function buildGoogleCalendarUrl(params: {
  title: string;
  date: string; // YYYY-MM-DD
  details?: string;
  location?: string;
  startTime?: string; // HH:mm, 24h, defaults to 10:00
  endTime?: string; // HH:mm, 24h, defaults to 10:30
}): string {
  const startTime = params.startTime || '10:00';
  const endTime = params.endTime || '10:30';
  const datePart = params.date.replace(/-/g, '');
  const start = `${datePart}T${startTime.replace(':', '')}00`;
  const end = `${datePart}T${endTime.replace(':', '')}00`;

  const qs = new URLSearchParams({
    action: 'TEMPLATE',
    text: params.title,
    dates: `${start}/${end}`,
    // Tells Google Calendar the above times are India time, regardless of
    // whichever timezone the viewer's own browser/account is set to.
    ctz: 'Asia/Kolkata'
  });
  if (params.details) qs.set('details', params.details);
  if (params.location) qs.set('location', params.location);

  return `https://calendar.google.com/calendar/render?${qs.toString()}`;
}
