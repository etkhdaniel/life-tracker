import assert from 'node:assert/strict';
import test from 'node:test';
import { appointmentGoogleDates, googleCalendarApi, googleDateFields, googleEventDisplay, googleEventEditable } from '../google-calendar.js';

const calendar = { id: 'test@example.com', summary: 'Example calendar', accessRole: 'owner' };
const rawEvent = {
  id: 'event1', summary: 'Test event', etag: '"old"', start: { date: '2027-03-07' },
  end: { date: '2027-03-09' }, organizer: { self: true },
};
const entry = { calendar, event: rawEvent };

test('Google all-day dates use an exclusive end and timed appointments round-trip across midnight', () => {
  const view = googleEventDisplay(entry);
  assert.equal(view.first, '2027-03-07');
  assert.equal(view.last, '2027-03-08');
  assert.equal(view.endDate, '2027-03-08');
  assert.deepEqual(googleDateFields({ date: view.first, endDate: view.endDate, time: '', endTime: '' }), {
    start: { date: '2027-03-07' }, end: { date: '2027-03-09' },
  });
  const fields = appointmentGoogleDates('2027-03-07', '23:30');
  assert.equal(fields.endDate, '2027-03-08');
  assert.equal(fields.endTime, '00:30');
  const body = googleDateFields(fields);
  assert.equal(new Date(body.end.dateTime) - new Date(body.start.dateTime), 3600000);
  assert.throws(() => googleDateFields({ ...fields, endTime: '' }), /both/);
});

test('the API reads calendars and paginated occurrences using the visible range and drops canceled events', async () => {
  const calls = [];
  const client = googleCalendarApi('synthetic-token', async (url, options) => {
    calls.push({ url, options });
    if (url.pathname.endsWith('calendarList')) return Response.json({ items: [calendar] });
    if (url.searchParams.get('pageToken')) return Response.json({ items: [rawEvent] });
    return Response.json({ items: [{ id: 'deleted', status: 'cancelled' }], nextPageToken: 'next' });
  });
  assert.deepEqual(await client.listCalendars(), [calendar]);
  assert.deepEqual(await client.listEvents(calendar, ['2027-03-07', '2027-03-08']), [entry]);
  assert.equal(calls[1].url.searchParams.get('singleEvents'), 'true');
  assert.equal(calls[1].url.searchParams.get('timeMin'), new Date('2027-03-07T00:00').toISOString());
  assert.equal(calls[1].url.searchParams.get('timeMax'), new Date('2027-03-09T00:00').toISOString());
  assert.equal(calls[2].url.searchParams.get('pageToken'), 'next');
  assert.equal(calls[1].options.headers.Authorization, 'Bearer synthetic-token');
});

test('Google writes retry a duplicate create safely and reject stale edits', async () => {
  const calls = [];
  const client = googleCalendarApi('synthetic-token', async (url, options) => {
    calls.push({ url, options });
    if (options.method === 'POST') return Response.json({}, { status: 409 });
    if (options.method === 'PATCH') return Response.json({}, { status: 412 });
    if (options.method === 'DELETE') return new Response(null, { status: 204 });
    return Response.json(rawEvent);
  });

  assert.deepEqual(await client.createEvent(calendar.id, { summary: 'Test event' }, 'db001'), rawEvent);
  assert.equal(JSON.parse(calls[0].options.body).id, 'db001');
  assert(calls[1].url.pathname.endsWith('/db001'));
  await assert.rejects(client.updateEvent(entry, { summary: 'New title' }), error => error.status === 412);
  assert.equal(calls[2].options.headers['If-Match'], rawEvent.etag);
  await client.deleteEvent(entry);
  assert.equal(calls[3].options.headers['If-Match'], rawEvent.etag);
  assert.equal(calls[3].url.searchParams.get('sendUpdates'), 'none');
  assert.equal(googleEventEditable(entry), true);
  assert.equal(googleEventEditable({ ...entry, calendar: { ...calendar, accessRole: 'reader' } }), false);
  assert.equal(googleEventEditable({ ...entry, event: { ...rawEvent, organizer: { self: false } } }), false);
});
