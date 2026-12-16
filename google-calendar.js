import { dateKey, fromKey, shift } from './planner.js';

export const defaultGoogleClientId = '539669919776-g00fqacoufp96n3vimd91ibc4616ips4.apps.googleusercontent.com';
export const googleScopes = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
];

const api = 'https://www.googleapis.com/calendar/v3';
const configKey = 'daybloom.google-calendar.settings';
const clock = value => [value.getHours(), value.getMinutes()].map(part => String(part).padStart(2, '0')).join(':');
const bound = (day, offset = 0) => {
  const value = shift(fromKey(day), offset);
  value.setHours(0, 0, 0, 0);
  return value.toISOString();
};

export const calendarWritable = calendar => ['writer', 'owner'].includes(calendar?.accessRole);
export const validGoogleClientId = value => /^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(value);

export function readGoogleSettings(storage) {
  try {
    const saved = JSON.parse(storage.getItem(configKey)) ?? {};
    return {
      clientId: validGoogleClientId(saved.clientId) ? saved.clientId : defaultGoogleClientId,
      calendarIds: Array.isArray(saved.calendarIds) ? saved.calendarIds.filter(id => typeof id === 'string') : [],
      target: typeof saved.target === 'string' ? saved.target : '',
    };
  } catch {
    return { clientId: defaultGoogleClientId, calendarIds: [], target: '' };
  }
}

export function saveGoogleSettings(storage, settings) {
  storage.setItem(configKey, JSON.stringify(settings));
}

let identityScript;
export function loadGoogleIdentity() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve(globalThis.google.accounts.oauth2);
  identityScript ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      if (globalThis.google?.accounts?.oauth2) resolve(globalThis.google.accounts.oauth2);
      else reject(new Error('Google sign-in did not initialize.'));
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Google sign-in could not load. Check your connection or browser settings.'));
    };
    document.head.append(script);
  }).catch(error => {
    identityScript = undefined;
    throw error;
  });
  return identityScript;
}

export function requestGoogleAccess(identity, clientId) {
  return new Promise((resolve, reject) => {
    const client = identity.initTokenClient({
      client_id: clientId,
      scope: googleScopes.join(' '),
      include_granted_scopes: false,
      callback: response => {
        if (response.error || !response.access_token || !identity.hasGrantedAllScopes(response, ...googleScopes)) {
          reject(new Error('Google Calendar access was not granted. Connect again and approve both permissions.'));
          return;
        }
        resolve({ token: response.access_token, validUntil: Date.now() + Number(response.expires_in) * 1000 });
      },
      error_callback: () => reject(new Error('Google sign-in closed or was blocked. Try Connect again.')),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

function apiError(status, reason) {
  const text = status === 401 ? 'Reconnect Google Calendar to continue.'
    : status === 412 ? 'This event changed in Google Calendar. Refresh it and try again.'
    : status === 404 || status === 410 ? 'This event or calendar is unavailable. Refresh to get the latest changes.'
    : status === 403 && reason === 'accessNotConfigured' ? 'Enable the Google Calendar API for this OAuth client in Google Cloud.'
    : status === 403 ? 'Google Calendar denied access to this calendar.'
    : status === 429 ? 'Google Calendar is temporarily limiting requests. Daybloom will retry on the next refresh.'
    : 'Google Calendar did not complete the request. Try again.';
  return Object.assign(new Error(text), { status });
}

export function googleCalendarApi(token, fetcher = fetch) {
  async function request(path, query, { method = 'GET', body, etag, signal } = {}) {
    const url = new URL(api + path);
    for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) url.searchParams.set(key, value);
    const headers = { Authorization: 'Bearer ' + token };
    if (body) headers['Content-Type'] = 'application/json';
    if (etag) headers['If-Match'] = etag;
    const result = await fetcher(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal });
    if (!result.ok) {
      const failure = await result.json().catch(() => ({}));
      throw apiError(result.status, failure.error?.errors?.[0]?.reason);
    }
    return result.status === 204 ? undefined : result.json();
  }

  async function list(path, query, signal) {
    const entries = [];
    let pageToken;
    do {
      const result = await request(path, { ...query, pageToken }, { signal });
      entries.push(...(result.items ?? []));
      pageToken = result.nextPageToken;
    } while (pageToken);
    return entries;
  }

  const eventsPath = calendarId => '/calendars/' + encodeURIComponent(calendarId) + '/events';
  const eventPath = (calendarId, eventId) => eventsPath(calendarId) + '/' + encodeURIComponent(eventId);
  const send = { sendUpdates: 'none', fields: 'id' };

  return {
    listCalendars: signal => list('/users/me/calendarList', {
      minAccessRole: 'reader', showHidden: 'false', fields: 'nextPageToken,items(id,summary,summaryOverride,accessRole,primary)',
    }, signal),
    async listEvents(calendar, dates, signal) {
      const entries = await list(eventsPath(calendar.id), {
        singleEvents: 'true', showDeleted: 'false', timeMin: bound(dates[0]), timeMax: bound(dates.at(-1), 1),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, maxResults: 250,
        fields: 'nextPageToken,items(id,summary,description,location,start,end,etag,status,eventType,organizer(self),locked,guestsCanModify,recurringEventId,htmlLink)',
      }, signal);
      return entries.filter(entry => entry.status !== 'cancelled').map(event => ({ calendar, event }));
    },
    async createEvent(calendarId, event, id) {
      try {
        return await request(eventsPath(calendarId), send, { method: 'POST', body: { ...event, id } });
      } catch (error) {
        if (error.status !== 409) throw error;
        return request(eventPath(calendarId, id), { fields: 'id' });
      }
    },
    updateEvent: ({ calendar, event }, body) =>
      request(eventPath(calendar.id, event.id), send, { method: 'PATCH', body, etag: event.etag }),
    deleteEvent: ({ calendar, event }) =>
      request(eventPath(calendar.id, event.id), { sendUpdates: 'none' }, { method: 'DELETE', etag: event.etag }),
  };
}

export function googleEventEditable({ calendar, event }) {
  return calendarWritable(calendar) && !event.locked && (!event.eventType || event.eventType === 'default') &&
    (event.organizer?.self !== false || event.guestsCanModify === true);
}

export const newGoogleEventId = () => 'db' + crypto.randomUUID().replaceAll('-', '');

export function googleEventDisplay({ calendar, event }) {
  const allDay = Boolean(event.start?.date);
  const start = new Date(event.start?.dateTime);
  const end = new Date(event.end?.dateTime);
  if (!allDay && (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()))) return null;
  if (allDay && !event.end?.date) return null;
  return {
    key: JSON.stringify([calendar.id, event.id]),
    title: event.summary || 'Untitled event',
    details: event.description ?? '',
    location: event.location ?? '',
    first: allDay ? event.start.date : dateKey(start),
    last: allDay ? dateKey(shift(fromKey(event.end.date), -1)) : dateKey(new Date(Math.max(start.getTime(), end.getTime() - 1))),
    endDate: allDay ? dateKey(shift(fromKey(event.end.date), -1)) : dateKey(end),
    time: allDay ? '' : clock(start),
    endTime: allDay ? '' : clock(end),
    recurring: Boolean(event.recurringEventId),
    allDay,
    htmlLink: typeof event.htmlLink === 'string' && /^https:\/\/calendar\.google\.com\//.test(event.htmlLink) ? event.htmlLink : '',
    calendarName: calendar.summaryOverride || calendar.summary || 'Google Calendar',
  };
}

export function googleDateFields({ date, endDate, time, endTime }) {
  if (!date || !endDate || endDate < date) throw new Error('Choose an end date on or after the start date.');
  if (!time && !endTime) return { start: { date }, end: { date: dateKey(shift(fromKey(endDate), 1)) } };
  if (!time || !endTime) throw new Error('Enter both a start time and an end time, or leave both blank for an all-day event.');
  const start = new Date(date + 'T' + time);
  const end = new Date(endDate + 'T' + endTime);
  if (!(end > start)) throw new Error('Choose an end time after the start time.');
  return { start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } };
}

export function appointmentGoogleDates(date, time) {
  if (!time) return { date, endDate: date, time: '', endTime: '' };
  const end = new Date(new Date(date + 'T' + time).getTime() + 3600000);
  return { date, endDate: dateKey(end), time, endTime: clock(end) };
}
