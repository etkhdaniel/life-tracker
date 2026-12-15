import { dateKey, fromKey, monday, shift } from './planner.js';
import { guidedDay, guidedEnd, guidedHref, guidedLength, guidedStart } from './journal.js';

export const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const routineCategories = ['Personal', 'Pet care', 'Fitness', 'Chores', 'Study', 'Other'];
export const resetChecklist = ['Review unfinished tasks', 'Check next week’s deadlines', 'Choose three priorities'];
export const agendaTypes = {
  todos: 'To-do', homework: 'Homework', appointments: 'Appointment', pet: 'Pet care', routines: 'Routine',
};

export function isCalendarDate(value) {
  return typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) && dateKey(fromKey(value)) === value;
}

export function weekBounds(key) {
  const start = monday(fromKey(key));
  return { start: dateKey(start), end: dateKey(shift(start, 6)), following: dateKey(shift(start, 7)) };
}

export function agendaDates(key, range) {
  const anchor = fromKey(key);
  if (range === 'day') return [key];
  if (range === 'week') {
    const start = monday(anchor);
    return weekdays.map((_, index) => dateKey(shift(start, index)));
  }
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12);
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0, 12).getDate();
  return Array.from({ length: last }, (_, index) => dateKey(shift(first, index)));
}

export function adjacentAgendaDate(key, range, direction) {
  const anchor = fromKey(key);
  if (range === 'month') return dateKey(new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1, 12));
  return dateKey(shift(anchor, direction * (range === 'week' ? 7 : 1)));
}

export function routineOccurs(routine, date) {
  return date >= routine.date && (!routine.endDate || date <= routine.endDate) &&
    routine.weekdays.includes((fromKey(date).getDay() + 6) % 7);
}

export function routineDone(routine, date) {
  return (routine.completedDates ?? []).includes(date);
}

export function agendaItems(items, dates, category = 'all') {
  const buckets = new Map(dates.map(date => [date, []]));
  for (const type of Object.keys(agendaTypes)) {
    if (category !== 'all' && category !== type) continue;
    for (const item of items[type]) {
      if (type === 'routines') {
        for (const date of dates) {
          if (routineOccurs(item, date)) buckets.get(date).push({ type, item, date, time: '', done: routineDone(item, date) });
        }
      } else if (buckets.has(item.date)) {
        buckets.get(item.date).push({ type, item, date: item.date, time: item.time ?? '', done: Boolean(item.done) });
      }
    }
  }
  for (const bucket of buckets.values()) {
    bucket.sort((a, b) => a.time.localeCompare(b.time) || a.item.title.localeCompare(b.item.title));
  }
  return buckets;
}

export function resetFor(state, key) {
  return state.weeklyResets[key] ?? { checks: [false, false, false], priorities: ['', '', ''] };
}

export function deadlinesFor(items, start) {
  const end = dateKey(shift(fromKey(start), 6));
  return ['homework', 'appointments', 'pet', 'todos'].flatMap(type =>
    items[type].filter(item => !item.done && item.date >= start && item.date <= end)
      .map(item => ({ type, item })))
    .sort((a, b) => a.item.date.localeCompare(b.item.date) || (a.item.time ?? '').localeCompare(b.item.time ?? ''));
}

export function guidedFavoriteKey(date, page) {
  return date + '/' + page;
}

export function validGuidedEntry(date, page) {
  return isCalendarDate(date) && date >= guidedStart && date <= guidedEnd &&
    guidedDay(date).exercises.some(exercise => String(exercise.page) === String(page));
}

const fold = text => String(text ?? '').normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase();

export function journalMatches(state, { query = '', date = '', mode = 'all', favorites = false } = {}) {
  const terms = fold(query).trim().split(/\s+/).filter(Boolean);
  if (date && !isCalendarDate(date)) return [];
  const matches = parts => {
    const text = fold(parts.join(' '));
    return terms.every(term => text.includes(term));
  };
  const result = [];
  if (mode !== 'guided') {
    for (const item of state.items.journal) {
      const favorite = state.journalFavorites.unguided[item.id] === true;
      if ((date && item.date !== date) || (favorites && !favorite) || !matches([item.title, item.body])) continue;
      result.push({ kind: 'unguided', id: item.id, date: item.date, title: item.title, detail: item.body, favorite });
    }
  }
  if (mode !== 'unguided') {
    const guidedDates = date ? [date] : agendaDatesForJournal(terms.length > 0, state);
    for (const key of guidedDates) {
      if (key < guidedStart || key > guidedEnd) continue;
      const day = guidedDay(key);
      for (const exercise of day.exercises) {
        const id = guidedFavoriteKey(key, exercise.page);
        const favorite = state.journalFavorites.guided[id] === true;
        const response = state.guidedResponses[key]?.[exercise.page];
        if ((favorites && !favorite) || (!terms.length && !date && !response && !favorite) ||
          !matches([exercise.prompt, exercise.affirmation, response, day.chapter, 'Day ' + day.day])) continue;
        const normalizedResponse = fold(response);
        const showResponse = response && (!terms.length || terms.some(term => normalizedResponse.includes(term)));
        result.push({
          kind: 'guided', id, date: key, title: exercise.prompt.split('\n\n')[0],
          detail: showResponse ? response : exercise.affirmation, favorite,
          href: guidedHref(key) + '/' + exercise.page,
        });
      }
    }
  }
  return result.sort((a, b) => b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind));
}

function agendaDatesForJournal(searchAll, state) {
  if (searchAll) return Array.from({ length: guidedLength }, (_, index) => dateKey(shift(fromKey(guidedStart), index)));
  return [...new Set([
    ...Object.keys(state.guidedResponses),
    ...Object.keys(state.journalFavorites.guided).map(key => key.split('/')[0]),
  ])];
}
