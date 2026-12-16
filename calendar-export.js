import { dateKey, fromKey, shift } from './planner.js';
import { agendaItems, agendaTypes } from './planning.js';

const hour = 60 * 60 * 1000;
const compactDate = value => value.replaceAll('-', '');
const compactUTC = value => value.toISOString().replace(/[-:]|\.\d{3}/g, '');
const encoder = new TextEncoder();

export function calendarEvents(items, dates, category) {
  return [...agendaItems(items, dates, category).values()].flat().map(({ type, item, date, time }) => ({
    id: type + '-' + item.id + (type === 'routines' ? '-' + date : ''),
    kind: agendaTypes[type],
    title: item.title,
    details: item.body ?? '',
    date, time,
  }));
}

function eventDates(event) {
  if (!event.time) return [compactDate(event.date), compactDate(dateKey(shift(fromKey(event.date), 1)))];
  const start = new Date(event.date + 'T' + event.time);
  return [compactUTC(start), compactUTC(new Date(start.getTime() + hour))];
}

export function googleCalendarLink(event, zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const url = new URL('https://calendar.google.com/calendar/r/eventedit');
  url.searchParams.set('action', 'TEMPLATE');
  url.searchParams.set('text', event.title);
  url.searchParams.set('dates', eventDates(event).join('/'));
  if (event.details) url.searchParams.set('details', event.details);
  if (event.time && zone) {
    url.searchParams.set('stz', zone);
    url.searchParams.set('etz', zone);
  }
  return url.href;
}

const escapeText = value => String(value).replaceAll('\\', '\\\\').replace(/\r\n|\r|\n/g, '\\n')
  .replaceAll(';', '\\;').replaceAll(',', '\\,');

function foldLine(line) {
  let output = '';
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      output += '\r\n ';
      bytes = 1;
    }
    output += character;
    bytes += size;
  }
  return output;
}

export function exportICalendar(events, generatedAt = new Date()) {
  const timestamp = compactUTC(generatedAt);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daybloom//Calendar Export//EN', 'CALSCALE:GREGORIAN'];
  for (const event of events) {
    const [start, end] = eventDates(event);
    const valueType = event.time ? '' : ';VALUE=DATE';
    lines.push('BEGIN:VEVENT',
      'UID:' + encodeURIComponent(event.id) + '@daybloom',
      'DTSTAMP:' + timestamp,
      'DTSTART' + valueType + ':' + start,
      'DTEND' + valueType + ':' + end,
      'SUMMARY:' + escapeText(event.title));
    if (event.details) lines.push('DESCRIPTION:' + escapeText(event.details));
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR', '');
  return lines.map(foldLine).join('\r\n');
}
