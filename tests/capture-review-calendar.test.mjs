import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBackup } from '../backup.js';
import { calendarEvents, exportICalendar, googleCalendarLink } from '../calendar-export.js';
import { convertCapture } from '../inbox.js';
import { initialState } from '../planner.js';
import { monthlyReview, recordGoalProgress } from '../review.js';

function fixture() {
  const state = initialState();
  state.items = Object.fromEntries(Object.keys(state.items).map(type => [type, []]));
  return state;
}

test('organizing an inbox thought preserves its details and moves it exactly once', () => {
  const state = fixture();
  const thought = { id: 'idea', title: 'Plan a visit', date: '2027-01-08', body: 'Bring a notebook.' };
  state.items.inbox.push(thought);
  for (const type of ['todos', 'appointments', 'notes']) {
    const newEntry = { ...thought, id: 'organized-' + type };
    const updated = convertCapture(state.items, thought.id, type, newEntry);
    assert.deepEqual(updated.inbox, []);
    assert.deepEqual(updated[type], [newEntry]);
    assert.deepEqual(state.items.inbox, [thought]);
    assert.equal(convertCapture(updated, thought.id, type, newEntry), null);
  }
  assert.equal(convertCapture(state.items, thought.id, 'journal', thought), null);
  assert.deepEqual(parseBackup(JSON.stringify(state)).items.inbox, [thought]);
});

test('monthly review counts elapsed occurrences and remembers monthly goal changes', () => {
  const state = fixture();
  state.items.routines.push({ id: 'morning', title: 'Morning walk', date: '2027-01-01', weekdays: [4], completedDates: ['2027-01-01'] });
  state.items.finances.push(
    { id: 'pay', title: 'Pay', amount: 125.35, date: '2027-01-05', direction: 'Income' },
    { id: 'food', title: 'Food', amount: 11.09, date: '2027-01-07', direction: 'Expense' },
    { id: 'later', title: 'Later expense', amount: 2, date: '2027-01-30', direction: 'Expense' },
  );
  const goal = { id: 'goal', title: 'Read more', date: '2026-12-03', progress: 3, target: 10, unit: 'books' };
  state.items.goals.push(goal);
  recordGoalProgress(goal, 4, '2027-01-02');
  recordGoalProgress(goal, 5, '2027-01-02');
  recordGoalProgress(goal, 8, '2027-02-04');
  const january = monthlyReview(state, '2027-01-10', '2027-01-10');
  assert.deepEqual(january.routineTotals, { completed: 1, scheduled: 2 });
  assert.deepEqual(january.money, { income: 125.35, expenses: 11.09, net: 114.26, transactionCount: 2 });
  assert.equal(january.goals[0].change, 2);
  assert.equal(january.goals[0].updates, 1);
  assert.deepEqual(parseBackup(JSON.stringify(state)).items.goals[0].progressHistory, goal.progressHistory);
});

test('Google Calendar links and calendar files preserve all-day boundaries and appointment times', () => {
  const state = fixture();
  state.items.homework.push({ id: 'essay', title: 'Writing, draft', date: '2027-01-31', course: 'English' });
  state.items.appointments.push({
    id: 'visit', title: 'Library visit', date: '2027-01-31', time: '14:30', body: 'Bring a notebook;\nMeet by the entrance.',
  });
  const events = calendarEvents(state.items, ['2027-01-31'], 'all');
  const [deadline, appointment] = events;
  assert.equal(events.length, 2);
  const deadlineLink = new URL(googleCalendarLink(deadline));
  assert.equal(deadlineLink.origin, 'https://calendar.google.com');
  assert.equal(deadlineLink.pathname, '/calendar/r/eventedit');
  assert.equal(deadlineLink.searchParams.get('dates'), '20270131/20270201');
  assert.equal(deadlineLink.searchParams.get('text'), deadline.title);
  const appointmentLink = new URL(googleCalendarLink(appointment, 'America/New_York'));
  const asUTC = value => value.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const start = new Date('2027-01-31T14:30');
  const end = new Date(start.getTime() + 3600000);
  assert.equal(appointmentLink.searchParams.get('dates'), asUTC(start) + '/' + asUTC(end));
  assert.equal(appointmentLink.searchParams.get('stz'), 'America/New_York');
  assert.equal(appointmentLink.searchParams.get('details'), appointment.details);

  const ics = exportICalendar(events, new Date('2027-01-20T12:00Z'));
  assert(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert(ics.endsWith('END:VCALENDAR\r\n'));
  assert(ics.includes('DTSTART;VALUE=DATE:20270131\r\nDTEND;VALUE=DATE:20270201'));
  assert(ics.includes('DTSTART:' + asUTC(start) + '\r\nDTEND:' + asUTC(end)));
  assert(ics.includes('SUMMARY:Writing\\, draft'));
  assert(ics.includes('DESCRIPTION:Bring a notebook\\;\\nMeet by the entrance.'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 2);

  const title = 'Étudier 🌿 '.repeat(15);
  const folded = exportICalendar([{ ...deadline, title }]);
  for (const line of folded.split('\r\n')) assert(Buffer.byteLength(line) <= 75);
  assert(folded.replace(/\r\n /g, '').includes('SUMMARY:' + title));
});
