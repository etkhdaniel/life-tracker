import { cards, initialState, pages } from './planner.js';
import { isCalendarDate, validGuidedEntry, weekBounds } from './planning.js';

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNumber = value => typeof value === 'number' && Number.isFinite(value);
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(value) &&
  !Object.hasOwn(Object.prototype, value) && value !== 'prototype';

function requireValid(condition, section) {
  if (!condition) throw new Error('The backup contains invalid ' + section + '.');
}

function restoreMap(value, validate, section) {
  requireValid(isRecord(value), section);
  for (const [key, entry] of Object.entries(value)) requireValid(validate(key, entry), section);
  return value;
}

const numberFields = {
  minutes: [1, 1440], progressPages: [0, 100000], targetPages: [1, 100000],
  target: [0.01, Infinity], progress: [0, Infinity], amount: [0.01, Infinity],
};
const booleanFields = ['done', 'stepDone', 'example'];

function checkItem(item, type) {
  requireValid(isRecord(item) && validId(item.id) && typeof item.title === 'string' &&
    item.title.trim() && isCalendarDate(item.date), type + ' entries');
  const clean = { id: item.id, title: item.title, date: item.date };
  for (const key of cards[type].fields.filter(field => !Object.hasOwn(clean, field))) {
    const value = item[key];
    if (key === 'weekdays') {
      requireValid(Array.isArray(value) && value.length && new Set(value).size === value.length &&
        value.every(day => Number.isInteger(day) && day >= 0 && day <= 6), 'routine weekdays');
    } else if (Object.hasOwn(numberFields, key)) {
      const [min, max] = numberFields[key];
      requireValid(isNumber(value) && value >= min && value <= max, type + ' entries');
    } else {
      requireValid(value === undefined || typeof value === 'string', type + ' entries');
      if (key === 'endDate') requireValid(!value || (isCalendarDate(value) && value >= item.date), 'routine dates');
      if (key === 'time') requireValid(!value || /^([01]\d|2[0-3]):[0-5]\d$/.test(value), 'appointment times');
    }
    if (value !== undefined) clean[key] = value;
  }
  for (const field of booleanFields) {
    if (typeof item[field] === 'boolean') clean[field] = item[field];
  }
  if (type === 'routines' && item.completedDates !== undefined) {
    requireValid(Array.isArray(item.completedDates) && item.completedDates.every(isCalendarDate), 'routine completions');
    clean.completedDates = [...new Set(item.completedDates)];
  }
  if (type === 'goals' && item.progressHistory !== undefined) {
    clean.progressHistory = restoreMap(item.progressHistory, (key, change) =>
      isCalendarDate(key) && isRecord(change) && isNumber(change.previous) &&
      change.previous >= 0 && isNumber(change.current) && change.current >= 0, 'goal progress history');
  }
  return clean;
}

export function parseBackup(text) {
  let source;
  try {
    source = JSON.parse(text);
  } catch {
    throw new Error('Choose a Daybloom JSON export.');
  }
  const defaults = initialState();
  requireValid(isRecord(source) && isRecord(source.items) &&
    Object.keys(defaults.items).some(key => Array.isArray(source.items[key])), 'planner data');

  const items = Object.fromEntries(Object.keys(defaults.items).map(type => {
    const entries = source.items[type] ?? [];
    requireValid(Array.isArray(entries), type + ' entries');
    const clean = entries.map(item => checkItem(item, type));
    requireValid(new Set(clean.map(item => item.id)).size === clean.length, type + ' entry IDs');
    return [type, clean];
  }));

  const profile = source.profile ?? defaults.profile;
  requireValid(isRecord(profile) && typeof profile.name === 'string' && typeof profile.avatar === 'string', 'profile data');
  const water = restoreMap(source.water ?? {}, (key, count) =>
    isCalendarDate(key) && Number.isInteger(count) && count >= 0 && count <= 999, 'water logs');
  const waterGoal = source.waterGoal ?? defaults.waterGoal;
  requireValid(Number.isInteger(waterGoal) && waterGoal >= 1 && waterGoal <= 24, 'water goal');

  const layouts = restoreMap(source.layouts ?? {}, (key, entries) => {
    if (!Object.hasOwn(pages, key) || !pages[key].cards || !Array.isArray(entries)) return false;
    return entries.every(entry => isRecord(entry) && pages[key].cards.includes(entry.key) &&
      ['regular', 'wide', 'full'].includes(entry.width) && Number.isInteger(entry.height) &&
      entry.height >= 0 && entry.height <= 680 && typeof entry.hidden === 'boolean') &&
      new Set(entries.map(entry => entry.key)).size === entries.length;
  }, 'card layouts');

  const guidedResponses = restoreMap(source.guidedResponses ?? {}, (key, responses) =>
    isRecord(responses) && Object.entries(responses).every(([page, response]) =>
      validGuidedEntry(key, page) && typeof response === 'string'), 'guided reflections');
  const weeklyResets = restoreMap(source.weeklyResets ?? {}, (key, reset) =>
    isCalendarDate(key) && weekBounds(key).start === key && isRecord(reset) &&
    Array.isArray(reset.checks) && reset.checks.length === 3 && reset.checks.every(value => typeof value === 'boolean') &&
    Array.isArray(reset.priorities) && reset.priorities.length === 3 && reset.priorities.every(value => typeof value === 'string'),
  'weekly resets');
  const favorites = source.journalFavorites ?? {};
  requireValid(isRecord(favorites), 'journal favorites');
  const journalFavorites = {
    guided: restoreMap(favorites.guided ?? {}, (key, value) => {
      const [date, page, extra] = key.split('/');
      return extra === undefined && validGuidedEntry(date, page) && value === true;
    }, 'guided favorites'),
    unguided: restoreMap(favorites.unguided ?? {}, (key, value) => validId(key) && value === true, 'unguided favorites'),
  };

  return {
    profile: { name: profile.name, avatar: profile.avatar },
    layouts, water, waterGoal, items, guidedResponses, weeklyResets, journalFavorites,
    hasExamples: source.hasExamples === true,
    waterExampleDay: isCalendarDate(source.waterExampleDay) ? source.waterExampleDay : null,
  };
}

export function backupCounts(state) {
  return {
    entries: Object.values(state.items).reduce((total, entries) => total + entries.length, 0),
    reflections: Object.values(state.guidedResponses).reduce((total, day) => total + Object.keys(day).length, 0),
    layouts: Object.keys(state.layouts).length,
  };
}
