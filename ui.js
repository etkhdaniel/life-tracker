import { icon } from './icons.js';
import { dateLabel, fromKey } from './planner.js';

export const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
export const shortDate = key => dateLabel(fromKey(key), { month: 'short', day: 'numeric' });
export const fullDate = key => dateLabel(fromKey(key), { weekday: 'long', month: 'long', day: 'numeric' });
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function button(action, label, glyph, options = {}) {
  const { kind = 'soft', data = '', disabled = false } = options;
  return `<button type="button" class="button ${kind}" data-action="${action}" ${data} ${disabled ? 'disabled' : ''}>${glyph ? icon(glyph, 16) : ''}${label}</button>`;
}

export function iconButton(action, label, glyph, data = '', disabled = false) {
  return `<button type="button" class="icon-button" data-action="${action}" aria-label="${escape(label)}" title="${escape(label)}" ${data} ${disabled ? 'disabled' : ''}>${icon(glyph, 17)}</button>`;
}

export function actionLink(href, label, glyph, kind = 'outline') {
  return `<a class="button ${kind}" href="${href}">${icon(glyph, 16)}${label}</a>`;
}

export function progressBar(value, max, label) {
  const percent = Math.round(clamp(value / max * 100, 0, 100));
  return `<div class="progress-track" role="progressbar" aria-label="${escape(label)}" aria-valuenow="${percent}"><span style="width:${percent}%"></span></div>`;
}

export function favoriteButton(kind, id, saved, name) {
  const label = (saved ? 'Remove favorite for ' : 'Favorite ') + name;
  return `<button type="button" class="icon-button favorite-button" data-action="journal-favorite" data-kind="${kind}" data-id="${escape(id)}"
    aria-pressed="${saved}" aria-label="${escape(label)}" title="${escape(label)}">${icon('star', 17)}</button>`;
}
