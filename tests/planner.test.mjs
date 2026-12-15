import assert from 'node:assert/strict';
import test from 'node:test';

import { backupCounts, parseBackup } from '../backup.js';
import { guidedDay, guidedEnd, guidedLength, guidedStart } from '../journal.js';
import { dateKey, fromKey, hydrateState, initialState, layoutFor, shift } from '../planner.js';
import {
  adjacentAgendaDate, agendaDates, agendaItems, deadlinesFor, guidedFavoriteKey,
  journalMatches, resetFor, routineDone, routineOccurs, weekBounds,
} from '../planning.js';

function plannerFixture() {
  const state = initialState();
  for (const key of Object.keys(state.items)) state.items[key] = [];
  state.water = {};
  state.hasExamples = false;
  state.waterExampleDay = null;
  return state;
}

test('all 365 guided dates retain their numbered exercises across the calendar', () => {
  assert.equal(guidedStart, '2027-01-01');
  assert.equal(guidedEnd, '2027-12-31');
  assert.equal(guidedLength, 365);
  const sourcePages = new Set();
  for (let index = 0; index < guidedLength; index++) {
    const date = dateKey(shift(fromKey(guidedStart), index));
    const entry = guidedDay(date);
    assert.equal(entry.day, index + 1, date);
    assert(entry.exercises.length > 0, date);
    for (const exercise of entry.exercises) {
      assert(exercise.affirmation && exercise.prompt, date);
      sourcePages.add(exercise.page);
    }
  }
  assert.equal(sourcePages.size, 367);
  assert.deepEqual(guidedDay('2027-04-16').exercises.map(exercise => exercise.page), [123, 124]);
  assert.deepEqual(guidedDay('2027-05-25').exercises.map(exercise => exercise.page), [167, 168]);
  assert.equal(guidedDay('2026-12-15').date, guidedStart);
  assert.equal(guidedDay('2028-01-01').date, guidedEnd);
});

test('the agenda groups dates across a year boundary and preserves separate routine completions', () => {
  const state = plannerFixture();
  const routine = {
    id: 'weekly', title: 'Pack a lunch', date: '2026-12-28', endDate: '2027-01-04',
    routineCategory: 'Personal', weekdays: [0, 2], completedDates: ['2026-12-28'],
  };
  state.items.routines.push(routine);
  state.items.appointments.push({ id: 'visit', title: 'Visit the library', date: '2026-12-30', time: '16:00' });
  state.items.todos.push({ id: 'return', title: 'Return library books', date: '2026-12-30', priority: 'Personal' });

  const week = agendaDates('2027-01-01', 'week');
  assert.deepEqual([week[0], week.at(-1)], ['2026-12-28', '2027-01-03']);
  const calendar = agendaItems(state.items, week);
  assert.deepEqual(calendar.get('2026-12-30').map(entry => entry.item.id), ['weekly', 'return', 'visit']);
  assert.equal(calendar.get('2026-12-28')[0].done, true);
  assert.equal(calendar.get('2026-12-30')[0].done, false);
  assert.equal(calendar.get('2026-12-31').length, 0);
  assert.equal(agendaItems(state.items, week, 'appointments').get('2026-12-30').length, 1);
  assert.equal(routineOccurs(routine, '2027-01-04'), true);
  assert.equal(routineOccurs(routine, '2027-01-06'), false);
  assert.equal(routineDone(routine, '2026-12-30'), false);
  assert.equal(agendaDates('2028-02-15', 'month').length, 29);
  assert.equal(adjacentAgendaDate('2026-12-31', 'month', 1), '2027-01-01');
});

test('weekly reset uses Monday boundaries and filters next week’s deadlines', () => {
  const state = plannerFixture();
  const bounds = weekBounds('2027-01-03');
  assert.deepEqual(bounds, { start: '2026-12-28', end: '2027-01-03', following: '2027-01-04' });

  state.items.homework.push({ id: 'essay', title: 'Essay outline', date: '2027-01-04', course: 'English' });
  state.items.todos.push(
    { id: 'finished', title: 'Finished task', date: '2027-01-05', done: true },
    { id: 'later', title: 'Later task', date: '2027-01-11' },
  );
  state.items.appointments.push({ id: 'booked', title: 'Appointment', date: '2027-01-10', time: '10:00' });
  assert.deepEqual(deadlinesFor(state.items, bounds.following).map(({ item }) => item.id), ['essay', 'booked']);
  assert.deepEqual(resetFor(state, bounds.start).checks, [false, false, false]);
  state.weeklyResets[bounds.start] = { checks: [true, false, false], priorities: ['Read a chapter', '', ''] };
  assert.equal(resetFor(state, bounds.start).priorities[0], 'Read a chapter');
});

test('journal search can find responses, prompts, and unguided entries with independent favorites', () => {
  const state = plannerFixture();
  state.items.journal.push({ id: 'free-entry', title: 'Morning thoughts', date: '2027-01-01', body: 'Enjoyed a quiet morning.' });
  state.guidedResponses['2027-01-01'] = { 14: 'Drafted my résumé.' };
  const bookmark = guidedFavoriteKey('2027-01-01', 14);
  state.journalFavorites.guided[bookmark] = true;

  assert.equal(journalMatches(state, { mode: 'unguided', query: 'quiet morning' })[0].id, 'free-entry');
  assert.equal(journalMatches(state, { mode: 'guided', query: 'resume' })[0].id, bookmark);
  assert.equal(journalMatches(state, { query: 'ultimate goal', date: '2027-01-01' })[0].href, '#notes/guided/2027-01-01/14');
  assert.deepEqual(journalMatches(state, { favorites: true }).map(result => result.id), [bookmark]);
  assert.deepEqual(journalMatches(state, { date: '2027-02-29' }), []);
});

test('backup round trips preserve current data and reject invalid dates before restoring', () => {
  const state = plannerFixture();
  state.profile.name = 'Test Planner';
  state.items.journal.push({ id: 'entry', title: 'First entry', date: '2027-01-01', body: 'Sample reflection' });
  state.items.routines.push({
    id: 'routine', title: 'Reading', date: '2027-01-01', weekdays: [4], routineCategory: 'Personal',
    completedDates: ['2027-01-01'],
  });
  state.guidedResponses['2027-01-01'] = { 14: 'Sample guided response' };
  state.journalFavorites.unguided.entry = true;
  state.weeklyResets['2026-12-28'] = { checks: [true, false, false], priorities: ['Read', '', ''] };
  state.layouts.notes = [{ key: 'journal', width: 'full', height: 330, hidden: false }];
  assert.deepEqual(parseBackup(JSON.stringify(state)), state);
  assert.deepEqual(backupCounts(state), { entries: 2, reflections: 1, layouts: 1 });
  state.items.journal[0].date = '2027-02-29';
  assert.throws(() => parseBackup(JSON.stringify(state)), /invalid journal entries/);
});

test('older planner data restores with new fields while preserving existing entries and layouts', () => {
  const old = {
    profile: { name: 'Previous Planner', avatar: '✿' },
    layouts: { notes: [{ key: 'journal', width: 'wide', height: 330, hidden: false }] },
    items: { journal: [{ id: 'old-entry', title: 'From an earlier version', date: '2026-12-15' }] },
  };
  const restored = parseBackup(JSON.stringify(old));
  assert.deepEqual(restored.items.journal, old.items.journal);
  assert.deepEqual(restored.items.routines, []);
  assert.deepEqual(restored.items.appointments, []);
  assert.deepEqual(restored.journalFavorites.unguided, {});
  assert.deepEqual(layoutFor(restored, 'notes')[0], old.layouts.notes[0]);
  assert.deepEqual(hydrateState(old).items.routines, []);
});
