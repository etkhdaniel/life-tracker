import { dateKey, fromKey, shift } from './planner.js';
import { dailyPrompts } from './journal-prompts.js';

export const guidedStart = '2027-01-01';
export const guidedLength = dailyPrompts.length;
export const guidedEnd = dateKey(shift(fromKey(guidedStart), guidedLength - 1));
const firstDayUTC = Date.parse(guidedStart);
const millisecondsPerDay = 24 * 60 * 60 * 1000;

const chapters = [
  [60, 'Career'],
  [114, 'Relationships'],
  [175, 'Financial'],
  [237, 'Self Discovery'],
  [296, 'Understanding Your Past'],
  [365, 'Long-Term Goals'],
];

export function guidedDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || dateKey(fromKey(value)) !== value) return guidedStart;
  if (value < guidedStart) return guidedStart;
  if (value > guidedEnd) return guidedEnd;
  return value;
}

export function guidedDay(value) {
  const date = guidedDate(value);
  const day = (Date.parse(date) - firstDayUTC) / millisecondsPerDay + 1;
  return {
    date,
    day,
    chapter: chapters.find(([lastDay]) => day <= lastDay)[1],
    exercises: dailyPrompts[day - 1],
  };
}

export function guidedHref(date) {
  return date ? '#notes/guided/' + date : '#notes/guided';
}
