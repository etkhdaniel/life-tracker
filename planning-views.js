import { icon } from './icons.js';
import { cards, dateKey, dateLabel, fromKey } from './planner.js';
import { agendaDates, agendaItems, agendaTypes, deadlinesFor, journalMatches, resetChecklist, resetFor, routineDone, routineOccurs, weekdays, weekBounds } from './planning.js';
import { actionLink, button, escape, favoriteButton, fullDate, iconButton, shortDate } from './ui.js';

export const toolNames = {
  agenda: 'Calendar & Agenda', reset: 'Weekly Reset', routines: 'Recurring Routines', find: 'Journal Search',
};

function heading(tool, subtitle, actions = '') {
  const fromNotes = tool === 'find';
  return `<div class="tool-heading">
    <div><a class="journal-back" href="${fromNotes ? '#notes' : '#week'}">${icon('left', 15)} ${fromNotes ? 'Notes' : 'My Week'}</a>
      <h1>${toolNames[tool]}</h1><p class="page-description">${subtitle}</p></div>
    <div class="tool-actions">${actions}</div>
  </div>`;
}

function dateToolbar(date, label, previousLabel, nextLabel, filters = '') {
  return `<div class="tool-toolbar">
    <div class="tool-period"><h2>${label}</h2>${filters}</div>
    <div class="tool-date-nav">
      ${button('tool-today', 'Today', null, { kind: 'outline small' })}
      ${iconButton('tool-prev', previousLabel, 'left')}
      <input class="tool-date-input" id="tool-date" type="date" value="${date}" min="1900-01-01" max="9999-12-31" aria-label="Jump to date" required>
      ${iconButton('tool-next', nextLabel, 'right')}
    </div>
  </div>`;
}

const rangeLabel = (start, end) => start === end ? fullDate(start) : shortDate(start) + ' – ' + shortDate(end);
const entryData = (type, id) => `data-card="${type}" data-id="${escape(id)}"`;

function markButton(action, attrs, checked, label) {
  return `<button type="button" class="check-button" data-action="${action}" ${attrs}
    aria-label="${escape(label)}" aria-pressed="${Boolean(checked)}">${checked ? icon('check', 14) : ''}</button>`;
}

function itemButton(type, item) {
  return `<button type="button" class="entry-title" data-action="entry" ${entryData(type, item.id)}>${escape(item.title)}</button>`;
}

export function resetView(state, date) {
  const { start, end, following } = weekBounds(date);
  const nextWeek = weekBounds(following);
  const reset = resetFor(state, start);
  const unfinished = state.items.todos.filter(item => !item.done && item.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const deadlines = deadlinesFor(state.items, following);
  return `<section class="tool-page">
    ${heading('reset', 'A Sunday check-in for the week you’re wrapping up.', actionLink('#week/agenda', 'Open agenda', 'calendar'))}
    ${dateToolbar(date, rangeLabel(start, end), 'Previous reset week', 'Next reset week')}
    <div class="reset-layout">
      <section class="tool-panel" aria-labelledby="reset-checklist-heading">
        <h2 id="reset-checklist-heading">Sunday checklist</h2>
        <div class="reset-checklist">${resetChecklist.map((label, index) =>
          `<label><input type="checkbox" data-reset-check="${index}" ${reset.checks[index] ? 'checked' : ''}>${label}</label>`).join('')}
        </div>
      </section>
      <section class="tool-panel" aria-labelledby="reset-priorities-heading">
        <h2 id="reset-priorities-heading">Three priorities for next week</h2>
        <p class="muted">${rangeLabel(nextWeek.start, nextWeek.end)}</p>
        <div class="reset-priorities">${reset.priorities.map((value, index) =>
          `<label class="form-field"><span>Priority ${index + 1}</span>
            <input type="text" maxlength="140" data-reset-priority="${index}" value="${escape(value)}"></label>`).join('')}
        </div>
      </section>
      <section class="tool-panel" aria-labelledby="reset-tasks-heading">
        <h2 id="reset-tasks-heading">Unfinished to-dos</h2>
        <p class="muted">Move anything you still need to do to ${shortDate(nextWeek.start)}.</p>
        ${unfinished.length ? `<ul class="tool-list">${unfinished.map(item => `<li class="tool-row">
          ${markButton('toggle', entryData('todos', item.id), false, 'Complete ' + item.title)}
          <div class="tool-row-main">${itemButton('todos', item)}<small>${shortDate(item.date)}</small></div>
          ${button('reset-move', 'Move to ' + shortDate(nextWeek.start), 'arrow', { kind: 'outline small', data: entryData('todos', item.id) })}
        </li>`).join('')}</ul>` : '<p class="empty">You’re caught up on to-dos.</p>'}
      </section>
      <section class="tool-panel" aria-labelledby="reset-deadlines-heading">
        <h2 id="reset-deadlines-heading">Next week’s deadlines</h2>
        <p class="muted">${rangeLabel(nextWeek.start, nextWeek.end)}</p>
        ${deadlines.length ? `<ul class="tool-list">${deadlines.map(({ type, item }) => `<li class="tool-row">
          <span class="card-icon tone-${cards[type].color}">${icon(cards[type].icon, 16)}</span>
          <div class="tool-row-main">${itemButton(type, item)}<small>${agendaTypes[type]} · ${shortDate(item.date)}</small></div>
        </li>`).join('')}</ul>` : '<p class="empty">Nothing scheduled for next week yet.</p>'}
      </section>
    </div>
  </section>`;
}

function agendaRow({ type, item, date, time, done }) {
  const attributes = entryData(type, item.id);
  const checkbox = cards[type].check || type === 'routines';
  const clock = time ? dateLabel(new Date(date + 'T' + time), { hour: 'numeric', minute: '2-digit' }) : '';
  const kind = { homework: item.course, pet: item.pet, routines: item.routineCategory }[type];
  return `<li class="tool-row ${done ? 'complete' : ''}">
    <span class="card-icon tone-${cards[type].color}">${icon(cards[type].icon, 16)}</span>
    <div class="tool-row-main">${itemButton(type, item)}
      <small>${[agendaTypes[type], kind, clock].filter(Boolean).map(escape).join(' · ')}</small></div>
    ${checkbox ? markButton(type === 'routines' ? 'routine-toggle' : 'toggle',
      attributes + ` data-date="${date}"`, done, 'Complete ' + item.title) : ''}
  </li>`;
}

function monthGrid(dates, buckets, anchor) {
  const offset = (fromKey(dates[0]).getDay() + 6) % 7;
  return `<div class="agenda-month" aria-label="Month calendar">
    ${weekdays.map(day => `<span class="month-weekday">${day}</span>`).join('')}
    ${'<span aria-hidden="true"></span>'.repeat(offset)}
    ${dates.map(date => {
      const entries = buckets.get(date);
      return `<button type="button" class="month-day" data-action="agenda-day" data-date="${date}"
        ${date === anchor ? 'aria-current="date"' : ''}
        aria-label="${fullDate(date)}, ${entries.length} scheduled">
        <strong>${fromKey(date).getDate()}</strong>
        <span aria-hidden="true">${entries.length ? entries.length + (entries.length === 1 ? ' item' : ' items') : ''}</span>
      </button>`;
    }).join('')}
  </div>`;
}

export function agendaView(state, date, range, type) {
  const dates = agendaDates(date, range);
  const buckets = agendaItems(state.items, dates, type);
  const label = range === 'month' ? dateLabel(fromKey(date), { month: 'long', year: 'numeric' })
    : rangeLabel(dates[0], dates[dates.length - 1]);
  const populated = dates.filter(key => buckets.get(key).length);
  const filters = `<div class="tool-filters" aria-label="Calendar view">
    ${['day', 'week', 'month'].map(value => `<button type="button" class="button outline small calendar-mode"
      data-action="agenda-range" data-range="${value}" aria-pressed="${range === value}">${value[0].toUpperCase() + value.slice(1)}</button>`).join('')}
    <select id="agenda-type" aria-label="Filter calendar by type">
      ${Object.entries({ all: 'All entries', ...agendaTypes }).map(([key, title]) =>
        `<option value="${key}" ${key === type ? 'selected' : ''}>${title}</option>`).join('')}
    </select>
  </div>`;
  return `<section class="tool-page">
    ${heading('agenda', 'Homework, appointments, to-dos, pet care, and routines in one place.',
      button('entry', 'New appointment', 'plus', { kind: 'primary', data: 'data-card="appointments"' }))}
    ${dateToolbar(date, label, 'Previous ' + range, 'Next ' + range, filters)}
    ${range === 'month' ? monthGrid(dates, buckets, date) : ''}
    <div class="agenda-lists">${populated.length ? populated.map(key => `<section class="tool-panel" aria-label="${fullDate(key)}">
      <h2>${fullDate(key)}</h2><ul class="tool-list">${buckets.get(key).map(agendaRow).join('')}</ul>
    </section>`).join('') : '<div class="tool-panel"><p class="empty">Nothing scheduled for this view.</p></div>'}</div>
  </section>`;
}

export function routineCard(state, date) {
  const entries = state.items.routines.filter(item => routineOccurs(item, date));
  return `<p class="muted">${fullDate(date)}</p>
    ${entries.length ? `<ul class="entries">${entries.map(item => {
      const done = routineDone(item, date);
      return `<li class="entry ${done ? 'complete' : ''}">
        ${markButton('routine-toggle', entryData('routines', item.id) + ` data-date="${date}"`, done, 'Complete ' + item.title)}
        <div class="entry-main">${itemButton('routines', item)}<small>${escape(item.routineCategory)}</small></div>
      </li>`;
    }).join('')}</ul>` : '<p class="empty">No routines scheduled for this day.</p>'}
    ${actionLink('#week/routines', 'Manage routines', 'repeat', 'text add-entry')}`;
}

export function routinesView(state, date) {
  const dates = agendaDates(date, 'week');
  const entries = state.items.routines;
  return `<section class="tool-page">
    ${heading('routines', 'Choose recurring days and check off each occurrence on its own.',
      button('entry', 'Add a routine', 'plus', { kind: 'primary', data: 'data-card="routines"' }))}
    ${dateToolbar(date, rangeLabel(dates[0], dates[6]), 'Previous routine week', 'Next routine week')}
    <section class="tool-panel routine-panel" aria-labelledby="routine-week">
      <h2 id="routine-week">Routine check-in</h2>
      ${entries.length ? `<div class="routine-table-wrap"><table class="routine-table">
        <thead><tr><th scope="col">Routine</th>${dates.map((key, index) =>
          `<th scope="col" ${key === dateKey() ? 'aria-current="date"' : ''}>${weekdays[index]}<small>${fromKey(key).getDate()}</small></th>`).join('')}</tr></thead>
        <tbody>${entries.map(item => `<tr><th scope="row">${itemButton('routines', item)}
          <small>${escape(item.routineCategory)} · ${item.weekdays.map(day => weekdays[day]).join(', ')}</small></th>
          ${dates.map(key => {
            const done = routineDone(item, key);
            return `<td>${routineOccurs(item, key) || done ? markButton('routine-toggle',
              entryData('routines', item.id) + ` data-date="${key}"`, done, 'Complete ' + item.title + ' on ' + fullDate(key)) : '<span class="routine-off">—</span>'}</td>`;
          }).join('')}</tr>`).join('')}</tbody>
      </table></div>` : '<p class="empty">Add a routine to choose its repeating days.</p>'}
    </section>
  </section>`;
}

function previewText(value, query) {
  if (!value) return '';
  const text = value.replace(/\s+/g, ' ');
  const firstTerm = query.trim().split(/\s+/)[0];
  const match = firstTerm ? text.toLowerCase().indexOf(firstTerm.toLowerCase()) : 0;
  const start = Math.max(0, match - 40);
  const end = Math.min(text.length, start + 160);
  return (start ? '…' : '') + escape(text.slice(start, end)) + (end < text.length ? '…' : '');
}

export function journalResults(state, filters) {
  const results = journalMatches(state, filters);
  if (!results.length) return '<p class="empty">No journal matches. Try changing your search or filters.</p>';
  return `<p class="muted result-count" role="status">${results.length} ${results.length === 1 ? 'match' : 'matches'}</p>
    <ul class="tool-list search-results">${results.map(result => `<li class="tool-row">
      <div class="tool-row-main">
        <small>${result.kind === 'guided' ? 'Guided' : 'Unguided'} · ${fullDate(result.date)}, ${fromKey(result.date).getFullYear()}</small>
        ${result.href ? `<a class="entry-title" href="${result.href}">${escape(result.title)}</a>`
          : itemButton('journal', { id: result.id, title: result.title })}
        ${result.detail ? `<p>${previewText(result.detail, filters.query)}</p>` : ''}
      </div>
      ${favoriteButton(result.kind, result.id, result.favorite, result.kind === 'guided' ? 'prompt on ' + shortDate(result.date) : result.title)}
    </li>`).join('')}</ul>`;
}

export function searchView(state, filters) {
  return `<section class="tool-page">
    ${heading('find', 'Find a prompt, revisit a reflection, or open your favorites.', actionLink('#notes/guided', 'Guided Journal', 'book'))}
    <div class="tool-panel">
      <form id="journal-search" class="journal-search-form" role="search" aria-label="Search both journals">
        <label class="form-field search-keyword"><span>Keywords</span><input name="query" type="search" value="${escape(filters.query)}" placeholder="Search prompts and entries…"></label>
        <label class="form-field"><span>Date</span><input name="date" type="date" value="${escape(filters.date)}" min="1900-01-01" max="9999-12-31"></label>
        <label class="form-field"><span>Journal</span><select name="mode">
          ${Object.entries({ all: 'Both journals', guided: 'Guided', unguided: 'Unguided' }).map(([mode, label]) =>
            `<option value="${mode}" ${filters.mode === mode ? 'selected' : ''}>${label}</option>`).join('')}
        </select></label>
        <label class="check-label"><input type="checkbox" name="favorites" ${filters.favorites ? 'checked' : ''}> Favorites only</label>
      </form>
      <div id="journal-results">${journalResults(state, filters)}</div>
    </div>
  </section>`;
}
