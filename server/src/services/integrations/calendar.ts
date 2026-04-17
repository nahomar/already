import { google, calendar_v3 } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';

export interface CalendarEvent {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  start: string;
  end: string;
  attendees: string[];
  isAllDay: boolean;
  status: string;
}

export async function getUpcomingEvents(
  oauth2Client: OAuth2Client,
  hoursAhead: number = 24
): Promise<CalendarEvent[]> {
  const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

  const now = new Date();
  const future = new Date(now.getTime() + hoursAhead * 60 * 60 * 1000);

  const res = await calendar.events.list({
    calendarId: 'primary',
    timeMin: now.toISOString(),
    timeMax: future.toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
    maxResults: 20,
  });

  const events = res.data.items || [];

  return events.map((event): CalendarEvent => ({
    id: event.id || '',
    summary: event.summary || 'Untitled',
    description: event.description || undefined,
    location: event.location || undefined,
    start: event.start?.dateTime || event.start?.date || '',
    end: event.end?.dateTime || event.end?.date || '',
    attendees: (event.attendees || []).map(a => a.email || '').filter(Boolean),
    isAllDay: !event.start?.dateTime,
    status: event.status || 'confirmed',
  }));
}

export async function getCalendarContext(oauth2Client: OAuth2Client): Promise<string> {
  try {
    const events = await getUpcomingEvents(oauth2Client);

    if (events.length === 0) {
      return 'No upcoming events in the next 24 hours.';
    }

    const lines = events.map(e => {
      const time = e.isAllDay ? 'All day' : new Date(e.start).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
      const attendeeStr = e.attendees.length > 0 ? ` (with ${e.attendees.slice(0, 3).join(', ')})` : '';
      const locationStr = e.location ? ` at ${e.location}` : '';
      return `- ${time}: ${e.summary}${attendeeStr}${locationStr}`;
    });

    return `Upcoming events (next 24h):\n${lines.join('\n')}`;
  } catch (err: any) {
    console.error('[Calendar] Error fetching events:', err.message);
    return 'Calendar unavailable.';
  }
}
