import { icon } from './icons.js';
import { cards, pages, initialState, hydrateState, layoutFor, storageKey, dateKey, fromKey, dateLabel, shift, monday } from './planner.js';
import { guidedDate, guidedDay, guidedEnd, guidedHref, guidedLength, guidedStart } from './journal.js';
import { adjacentAgendaDate, agendaDates, guidedFavoriteKey, isCalendarDate, resetFor, routineCategories, routineDone, routineOccurs, validGuidedEntry, weekdays, weekBounds } from './planning.js';
import { agendaView, calendarExportView, inboxView, journalResults, monthlyReviewView, resetView, routineCard, routinesView, searchView, toolNames } from './planning-views.js';
import { backupCounts, parseBackup } from './backup.js';
import { calendarEvents, exportICalendar } from './calendar-export.js';
import { convertCapture, inboxDestinations } from './inbox.js';
import { recordGoalProgress } from './review.js';
import { setupGoogleSync } from './google-sync.js';
import { createDocumentIndex, graphHref, parseDocumentRoute } from './document-graph.js';
import { documentGraphView, mountDocumentGraph } from './document-graph-view.js';
import { actionLink, button, clamp, escape, favoriteButton, fullDate, iconButton, progressBar, shortDate } from './ui.js';

const $ = (selector) => document.querySelector(selector);
const main = $('#main');
const dialog = $('#dialog');
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const today = () => dateKey();

let state = initialState();
let localAvailable = true;
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) state = hydrateState(JSON.parse(saved));
  else localStorage.setItem(storageKey, JSON.stringify(state));
} catch {
  localAvailable = false;
}

let selected = today();
let editPage = 'week';
let page = 'week';
let tool;
let journalDate;
let selectedGoal;
let toastTimer;
let pendingBackup;
let exportSelection = [];
let agendaRange = 'week';
let agendaType = 'all';
const toolDates = {};
const journalFilters = { query: '', date: '', mode: 'all', favorites: false };
const documentGraph = createDocumentIndex();
const graphViewState = { visible: new Set(), selected: undefined, mode: '2d' };
let graphController;
let documentDialogRoute;
const googleSync = setupGoogleSync({
  dialog, openDialog, redraw: render, notify: flash,
  agendaDates: () => tool === 'agenda' ? agendaDates(toolDates.agenda, agendaRange) : null,
  onMove: id => {
    const items = { ...state.items, appointments: state.items.appointments.filter(item => item.id !== id) };
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...state, items }));
      state.items = items;
      localAvailable = true;
    } catch {
      throw new Error('The event was saved in Google Calendar. Daybloom could not remove the local copy. Retry to complete the move.');
    }
  },
});

function flash(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('shown');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('shown'), 2600);
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    localAvailable = true;
  } catch {
    localAvailable = false;
    flash('Browser storage is unavailable. Changes are temporary.');
  }
}

function avatar() {
  return `<span class="avatar" aria-hidden="true">${escape(state.profile.avatar)}</span>`;
}

function renderShell() {
  const name = escape(state.profile.name || 'My profile');
  $('#profile').innerHTML = `${avatar()}<span class="profile-text"><strong>${name}</strong><small>Personal planner</small></span>${icon('right', 15)}`;
  $('#navigation').innerHTML = Object.entries(pages).map(([key, entry]) =>
    `<a class="nav-link ${key === page ? 'active' : ''}" href="#${key}" ${key === page ? 'aria-current="page"' : ''}>${icon(entry.icon, 19)}<span>${entry.title}</span></a>`
  ).join('');
  $('#top-icon').innerHTML = icon('home', 16);
  $('#capture-icon').innerHTML = icon('journal', 16);
  const inboxCount = state.items.inbox.length;
  $('#inbox-link').innerHTML = `${icon('inbox', 17)} <span>Inbox</span>${inboxCount ? `<small>${inboxCount}</small>` : ''}`;
  $('#inbox-link').setAttribute('aria-label', inboxCount ? 'Inbox, ' + inboxCount + ' to sort' : 'Inbox');
  const title = journalDate ? 'Guided Journal' : toolNames[tool] ?? pages[page].title;
  $('#breadcrumb').textContent = title;
  $('#quick-add').innerHTML = `${icon('plus', 17)} Quick add`;
  const week = dateKey(monday(new Date()));
  const end = dateKey(shift(fromKey(week), 6));
  const tasks = state.items.todos.filter(item => item.date >= week && item.date <= end);
  const done = tasks.filter(item => item.done).length;
  $('#sidebar-progress').innerHTML = `<span>${icon('spark', 17)} This week</span>
    ${progressBar(done, tasks.length || 1, 'Weekly tasks complete')}
    <small>${done} of ${tasks.length} tasks complete</small>`;
  $('#local-status').innerHTML = '<span></span> ' + (localAvailable ? 'Saved on this device' : 'Temporary session');
  document.title = 'Daybloom · ' + title;
}

function hero() {
  const start = dateKey(monday(fromKey(selected)));
  const end = dateKey(shift(fromKey(start), 6));
  const pending = state.items.todos.filter(item => !item.done && item.date >= start && item.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const assignment = state.items.homework.filter(item => !item.done && item.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const firstName = state.profile.name.trim().split(/\s+/)[0];
  return `<div class="week-title"><div><p class="eyebrow">${fullDate(today())}</p><h1>My Week</h1>
    <p class="page-description">${firstName ? 'Hi, ' + escape(firstName) + '. Here’s what’s on your plate this week.' : 'A little room for everything on your plate.'}</p></div>
    <div class="tool-actions">
      ${actionLink('#week/reset', 'Weekly Reset', 'spark')}
      ${actionLink('#week/agenda', 'Calendar &amp; Agenda', 'calendar')}
      ${actionLink('#week/routines', 'Routines', 'repeat')}
      ${actionLink('#week/review', 'Monthly Review', 'chart')}
      ${button('entry', 'New task', 'plus', { kind: 'primary', data: 'data-card="todos"' })}
    </div>
    </div>
    <section class="feature" aria-labelledby="week-focus">
      <div class="cover cover-planner" aria-hidden="true"></div>
      <div class="feature-copy"><p class="eyebrow"><span class="status-dot"></span> Weekly focus</p><h2 id="week-focus">${pending.length ? escape(pending[0].title) : 'Make space for what matters'}</h2>
      <p>${pending.length ? shortDate(pending[0].date) + ' · ' + escape(pending[0].priority) : 'Nothing left on your to-do list this week.'}</p>
      ${pending.length ? button('toggle', 'Mark done', 'check', { kind: 'outline small', data: `data-card="todos" data-id="${escape(pending[0].id)}"` }) : button('entry', 'Plan a task', 'plus', { kind: 'outline small', data: 'data-card="todos"' })}</div>
      <div class="feature-aside"><p class="eyebrow">Up next for school</p>
      ${assignment ? `<button type="button" class="feature-link" data-action="entry" data-card="homework" data-id="${escape(assignment.id)}">${icon('school', 17)}<span><strong>${escape(assignment.title)}</strong><small>${escape(assignment.course)} · ${shortDate(assignment.date)}</small></span>${icon('right', 15)}</button>` : '<p class="muted">You’re caught up on homework.</p>'}</div>
    </section>`;
}

function weekCalendar() {
  const start = monday(fromKey(selected));
  const end = shift(start, 6);
  const startKey = dateKey(start);
  const endKey = dateKey(end);
  const range = start.getMonth() === end.getMonth()
    ? shortDate(startKey) + ' – ' + end.getDate()
    : shortDate(startKey) + ' – ' + shortDate(endKey);
  return `<section class="week-panel" aria-labelledby="week-heading">
    <div class="week-head"><h2 id="week-heading">${icon('calendar', 19)} My Week</h2>
      <div class="week-actions">
        ${button('today', 'Today', null, { kind: 'outline small' })}
        ${iconButton('week-back', 'Previous week', 'left')}
        <strong class="week-range">${range}</strong>
        ${iconButton('week-forward', 'Next week', 'right')}
      </div>
    </div>
    <div class="days">${Array.from({ length: 7 }, (_, index) => {
      const date = shift(start, index);
      const key = dateKey(date);
      const pending = [...state.items.todos, ...state.items.homework].filter(item => item.date === key && !item.done).length;
      return `<button class="day ${key === selected ? 'selected' : ''}" type="button" data-action="day" data-date="${key}"
        aria-pressed="${key === selected}" ${key === today() ? 'aria-current="date"' : ''}
        aria-label="${fullDate(key)}${pending ? ', ' + pending + ' pending' : ''}">
        <span>${dateLabel(date, { weekday: 'short' })}</span><strong>${date.getDate()}</strong><i class="${pending ? 'has-tasks' : ''}"></i>
      </button>`;
    }).join('')}</div>
  </section>`;
}

function header(title, subtitle, glyph) {
  return `<section class="page-heading"><span class="page-icon">${icon(glyph, 27)}</span><div><h1>${title}</h1><p>${subtitle}</p></div></section>`;
}

function goalSpotlight() {
  const goals = state.items.goals;
  const goal = goals.find(item => item.id === selectedGoal) || goals[0];
  if (!goal) return '';
  const percent = Math.round(clamp(goal.progress / goal.target * 100, 0, 100));
  const data = `data-card="goals" data-id="${escape(goal.id)}"`;
  const checkpoints = [25, 50, 75, 100];
  const cover = ['books', 'planner', 'movement'][goals.indexOf(goal) % 3];
  return `<section class="goal-spotlight" aria-label="Goal overview">
    <div class="goal-pills" aria-label="Select a goal">${goals.map(item =>
      `<button type="button" data-action="select-goal" data-id="${escape(item.id)}" aria-pressed="${item === goal}">${escape(item.title)}</button>`).join('')}</div>
    <div class="feature goal-feature">
      <div class="cover cover-${cover}" aria-hidden="true"></div>
      <div class="feature-copy"><p class="eyebrow">Goal progress</p><h2>${escape(goal.title)}</h2>
      <p class="goal-values"><strong>${number.format(goal.progress)}</strong> / ${number.format(goal.target)} ${escape(goal.unit)}</p>
      <div class="milestones" aria-label="${percent}% of goal">${checkpoints.map(value =>
        `<span class="${percent >= value ? 'reached' : ''}"><i></i>${value}%</span>`).join('')}</div>
      <div class="feature-actions">${button('goal-progress', 'Log progress', 'plus', { kind: 'primary small', data })}
      ${button('entry', 'Edit goal', null, { kind: 'outline small', data })}</div></div>
      <div class="feature-aside"><p class="eyebrow">Next step</p>
      ${goal.nextStep ? `<button type="button" class="feature-link ${goal.stepDone ? 'step-done' : ''}" data-action="goal-step" ${data} aria-pressed="${Boolean(goal.stepDone)}">
        ${icon(goal.stepDone ? 'check' : 'todo', 17)}<span><strong>${escape(goal.nextStep)}</strong></span></button>` : '<p class="muted">Add a next step when you edit this goal.</p>'}
      ${goal.body ? `<p class="goal-note">${escape(goal.body)}</p>` : ''}</div>
    </div></section>`;
}

function visibleItems(key) {
  const entries = state.items[key];
  if (key === 'todos' || key === 'meals') return entries.filter(item => item.date === (page === 'week' ? selected : today()));
  if (key === 'finances') return entries.filter(item => item.date.startsWith(today().slice(0, 7))).sort((a, b) => b.date.localeCompare(a.date));
  if (key === 'homework' || key === 'pet') {
    return entries.filter(item => page !== 'week' || (item.date <= dateKey(shift(monday(fromKey(selected)), 6)) && (!item.done || item.date >= dateKey(monday(fromKey(selected))))))
      .sort((a, b) => Number(Boolean(a.done)) - Number(Boolean(b.done)) || a.date.localeCompare(b.date));
  }
  if (key === 'fitness' && page === 'week') {
    const start = monday(fromKey(selected));
    return entries.filter(item => item.date >= dateKey(start) && item.date <= dateKey(shift(start, 6)));
  }
  return entries;
}

function waterContent() {
  const key = page === 'week' ? selected : today();
  const count = state.water[key] || 0;
  const goal = state.waterGoal;
  const shownDrops = Math.min(goal, 10);
  const filled = Math.floor(clamp(count / goal, 0, 1) * shownDrops);
  return `<div class="water-count"><strong>${count}</strong><span>/ ${goal} glasses</span></div>
    <div class="water-drops" aria-hidden="true">${Array.from({ length: shownDrops }, (_, index) =>
      `<span class="${index < filled ? 'filled' : ''}">${icon('water', 22)}</span>`).join('')}</div>
    <p class="muted water-note">${count >= goal ? 'Daily goal reached!' : (goal - count) + ' to reach your daily goal'}</p>
    <div class="water-actions">${iconButton('water-down', 'Remove a glass', 'minus', '', count === 0)}
      ${button('water-up', 'Log a glass', 'plus')}${button('water-goal', 'Goal', null, { kind: 'text small' })}</div>`;
}

function profileContent() {
  return `<div class="profile-card">${avatar()}<div><strong>${escape(state.profile.name || 'Your name')}</strong><p class="muted">Personal planner</p></div></div>
    <p class="muted">Your entries and layouts are saved in this browser.</p>${button('profile-edit', 'Edit profile', 'edit')}`;
}

function itemDescription(key, item) {
  switch (key) {
    case 'homework':
      return `<small>${escape(item.course)} · ${shortDate(item.date)}</small>`;
    case 'meals':
      return `<small>${escape(item.meal)}</small>`;
    case 'fitness':
    case 'study':
      return `<small>${item.minutes} min · ${shortDate(item.date)}</small>`;
    case 'pet':
      return `<small>${escape(item.pet)} · ${shortDate(item.date)}</small>`;
    case 'classes':
      return `<small>${escape(item.schedule)}</small>`;
    case 'journal':
      return `<small>${shortDate(item.date)}</small>`;
    case 'reading':
      return `<small>${escape(item.author)} · ${item.progressPages} / ${item.targetPages} pages</small>`;
    case 'goals':
      return `<small>${number.format(item.progress)} / ${number.format(item.target)} ${escape(item.unit)}</small>`;
    case 'finances':
      return `<small>${shortDate(item.date)} · ${escape(item.direction)}</small>`;
    default:
      return '';
  }
}

function entryRow(key, item) {
  const config = cards[key];
  const data = `data-card="${key}" data-id="${escape(item.id)}"`;
  return `<li class="entry ${item.done ? 'complete' : ''}">
    ${config.check ? `<button type="button" class="check-button" data-action="toggle" ${data} aria-pressed="${Boolean(item.done)}" aria-label="Complete ${escape(item.title)}">${item.done ? icon('check', 14) : ''}</button>` : ''}
    <div class="entry-main">
      <button type="button" class="entry-title" data-action="entry" ${data}>${escape(item.title)}</button>
      ${itemDescription(key, item)}
      ${item.body ? `<p class="entry-preview">${escape(item.body)}</p>` : ''}
      ${key === 'reading' ? progressBar(item.progressPages, item.targetPages, item.title + ' progress') : ''}
      ${key === 'goals' ? progressBar(item.progress, item.target, item.title + ' progress') : ''}
    </div>
    ${key === 'todos' ? `<span class="tag ${item.priority === 'Errands' ? 'tag-peach' : ''}">${escape(item.priority)}</span>` : ''}
    ${key === 'finances' ? `<span class="amount ${item.direction === 'Income' ? 'income' : ''}">${item.direction === 'Income' ? '+' : '−'}${dollars.format(item.amount)}</span>` : ''}
    ${key === 'journal' ? favoriteButton('unguided', item.id, state.journalFavorites.unguided[item.id] === true, item.title) : ''}
  </li>`;
}

function entriesContent(key) {
  const items = visibleItems(key);
  const completed = items.filter(item => item.done).length;
  const balance = key === 'finances' ? items.reduce((sum, item) => sum + item.amount * (item.direction === 'Income' ? 1 : -1), 0) : 0;
  return `${key === 'todos' ? `<div class="task-summary"><span>${completed} of ${items.length} done</span>${progressBar(completed, items.length || 1, 'Task completion')}</div>` : ''}
    ${key === 'finances' ? `<div class="balance"><strong>${dollars.format(balance)}</strong><span> net in ${dateLabel(new Date(), { month: 'long' })}</span></div>` : ''}
    ${items.length ? `<ul class="entries">${items.map(item => entryRow(key, item)).join('')}</ul>` : `<p class="empty">${cards[key].empty}</p>`}
    ${button('entry', cards[key].add, 'plus', { kind: 'text add-entry', data: `data-card="${key}"` })}`;
}

function guidedCard() {
  const day = guidedDay(page === 'week' ? selected : today());
  const prompt = day.exercises[0].prompt;
  const written = Object.hasOwn(state.guidedResponses, day.date);
  const opening = (page === 'week' ? selected : today()) < guidedStart;
  return `<div class="guided-preview">
    <p class="eyebrow">${opening ? 'Starts January 1, 2027' : 'Day ' + day.day + ' · ' + escape(day.chapter)}</p>
    <p class="guided-preview-prompt">${escape(prompt.split('\n')[0])}</p>
    <a class="button soft" href="${guidedHref(day.date)}">${written ? 'Continue entry' : opening ? 'Preview Day 1' : 'Open daily prompt'} ${icon('arrow', 15)}</a>
  </div>`;
}

function journalView() {
  const { date, day, chapter, exercises } = guidedDay(journalDate);
  const replies = state.guidedResponses[date] ?? {};
  const answeredDates = Object.keys(state.guidedResponses).sort();
  const calendarLabel = dateLabel(fromKey(date), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const stepLink = (offset, label, glyph) => {
    if (day + offset < 1 || day + offset > guidedLength) {
      return `<button type="button" class="icon-button" disabled aria-label="${label}">${icon(glyph, 17)}</button>`;
    }
    const destination = dateKey(shift(fromKey(date), offset));
    return `<a class="icon-button" href="${guidedHref(destination)}" aria-label="${label}" title="${label}">${icon(glyph, 17)}</a>`;
  };
  const savedLabel = localAvailable
    ? answeredDates.includes(date) ? 'Saved on this device' : 'Edits save as you type.'
    : 'Changes are temporary in this browser.';
  return `<section class="journal-page" aria-labelledby="journal-heading">
    <div class="journal-heading">
      <div><a class="journal-back" href="#notes">${icon('left', 15)} Notes</a>
      <h1 id="journal-heading">Guided Journal</h1>
      <p class="page-description"><cite>365 Days of Self Discovery</cite> by Chanelle Garrow</p></div>
      <div class="tool-actions">
        ${actionLink('#notes/find', 'Search journals', 'search')}
        <a class="button outline" href="${guidedHref()}">${icon('calendar', 16)} ${today() < guidedStart ? 'Day 1' : 'Today'}</a>
      </div>
    </div>
    <div class="journal-calendar">
      <div class="journal-date-copy">
        <p class="eyebrow">Day ${day} of ${guidedLength} · ${escape(chapter)}</p>
        <h2>${calendarLabel}</h2>
      </div>
      <div class="journal-date-nav">
        ${stepLink(-1, 'Previous journal day', 'left')}
        <label class="form-field journal-date-control"><span>Jump to date</span>
          <input type="date" id="guided-date" value="${date}" min="${guidedStart}" max="${guidedEnd}" required>
        </label>
        ${stepLink(1, 'Next journal day', 'right')}
      </div>
    </div>
    <div class="journal-layout">
      <div class="journal-exercises">
        ${exercises.map(({ page: sourcePage, affirmation, prompt }, index) => {
          const paragraphs = prompt.split('\n\n');
          const promptId = 'journal-prompt-' + sourcePage;
          const key = guidedFavoriteKey(date, sourcePage);
          return `<article class="journal-entry" id="guided-exercise-${sourcePage}" aria-labelledby="${promptId}">
            <div class="journal-prompt">
              <div class="journal-prompt-label">
                <p class="eyebrow">${exercises.length > 1 ? 'Exercise ' + (index + 1) + ' · ' : ''}Prompt · PDF page ${sourcePage}</p>
                ${favoriteButton('guided', key, state.journalFavorites.guided[key] === true, 'prompt on ' + shortDate(date))}
              </div>
              <h3 id="${promptId}">${escape(paragraphs[0])}</h3>
              ${paragraphs.slice(1).map(paragraph => `<p class="journal-exercise-text">${escape(paragraph)}</p>`).join('')}
              <p class="journal-affirmation">${escape(affirmation)}</p>
            </div>
            <label class="form-field journal-writing"><span>Your reflection</span>
              <textarea rows="8" maxlength="10000" data-journal-page="${sourcePage}" aria-describedby="${promptId} guided-save-state"
                placeholder="Start writing here…">
${escape(replies[sourcePage])}</textarea>
            </label>
          </article>`;
        }).join('')}
      </div>
      <aside class="journal-sidebar" aria-label="Journal progress">
        <div class="journal-progress">
          <span class="card-icon">${icon('book', 20)}</span>
          <h3>Your journal</h3>
          <p id="guided-count">${answeredDates.length} of ${guidedLength} days with entries</p>
          <div id="guided-completion">${progressBar(answeredDates.length, guidedLength, 'Days with journal entries')}</div>
          <label class="form-field journal-saved"><span>Revisit a saved day</span>
            <select id="guided-saved" ${answeredDates.length ? '' : 'disabled'}>
              <option value="">${answeredDates.length ? 'Choose a date' : 'No saved days yet'}</option>
              ${answeredDates.map(key => `<option value="${escape(key)}">${shortDate(key)} · Day ${guidedDay(key).day}</option>`).join('')}
            </select>
          </label>
        </div>
        <p class="journal-save-state" id="guided-save-state" role="status">${icon('check', 15)} <span>${savedLabel}</span></p>
      </aside>
    </div>
  </section>`;
}

function renderCard({ key, width, height }) {
  const card = cards[key];
  const data = `data-card="${key}"`;
  const customCard = {
    water: waterContent, profile: profileContent, guided: guidedCard, routines: () => routineCard(state, selected),
  }[key];
  const contents = customCard ? customCard() : entriesContent(key);
  const cover = { goals: 'planner', reading: 'books', fitness: 'movement', finances: 'water' }[key];
  return `<article class="card tone-${card.color}" data-key="${key}" data-width="${width}" aria-labelledby="card-${key}" ${height ? `style="--card-height:${height}px"` : ''}>
    ${page === 'goals' && cover ? `<div class="card-cover cover cover-${cover}" aria-hidden="true"></div>` : ''}
    <header class="card-head"><span class="card-icon">${icon(card.icon, 20)}</span><h3 id="card-${key}">${card.title}</h3>
      ${iconButton('card-options', card.title + ' options', 'more', data)}
    </header>
    <div class="card-body">${contents}</div>
    <button type="button" class="resize-handle" data-action="card-options" ${data} aria-label="Resize ${card.title}" title="Drag to resize or press for size options">${icon('resize', 15)}</button>
  </article>`;
}

function cardGrid() {
  const layouts = layoutFor(state, page).filter(entry => !entry.hidden);
  return layouts.length
    ? `<div class="card-grid">${layouts.map(renderCard).join('')}</div>`
    : `<div class="empty-dashboard"><p>All cards on this dashboard are hidden.</p><a class="button soft" href="#edit">Edit layout</a></div>`;
}

const widths = { regular: 'Regular', wide: 'Wide', full: 'Full width' };
const heights = { 0: 'Default', 240: 'Short', 330: 'Medium', 460: 'Tall' };

function layoutEditor() {
  const layout = layoutFor(state, editPage);
  return `${header('Edit layouts', pages.edit.description, 'edit')}
    <section class="editor-panel" aria-labelledby="editor-heading">
      <div class="editor-head"><h2 id="editor-heading">Dashboard cards</h2>
      <label class="select-page">Dashboard <select id="edit-page">${Object.entries(pages).filter(([, entry]) => entry.cards).map(([key, entry]) =>
        `<option value="${key}" ${key === editPage ? 'selected' : ''}>${entry.title}</option>`).join('')}</select></label></div>
      <div class="layout-list">${layout.map((entry, index) => {
        const card = cards[entry.key];
        const data = `data-card="${entry.key}"`;
        return `<div class="layout-row tone-${card.color}">
          <span class="card-icon">${icon(card.icon, 19)}</span><strong>${card.title}</strong>
          <label class="layout-check"><input type="checkbox" data-layout="visibility" ${data} ${entry.hidden ? '' : 'checked'} aria-label="Show ${card.title}"> Show</label>
          <select data-layout="width" ${data} aria-label="${card.title} width">${options(widths, entry.width)}</select>
          <div class="reorder">${iconButton('move-up', 'Move ' + card.title + ' up', 'up', data, index === 0)}
          ${iconButton('move-down', 'Move ' + card.title + ' down', 'down', data, index === layout.length - 1)}</div>
        </div>`;
      }).join('')}</div>
      <div class="editor-foot">${button('reset-layout', 'Reset layout', null, { kind: 'outline' })}
      <a class="button primary" href="#${editPage}">View dashboard ${icon('arrow', 16)}</a></div>
    </section>
    <section class="editor-panel data-panel"><div><h2>Planner data</h2><p>Download or restore a backup of this planner.</p></div>
      <div>${state.hasExamples ? button('clear-examples', 'Remove example entries', null, { kind: 'outline' }) : ''}
      ${button('restore', 'Restore backup', 'upload', { kind: 'outline' })}
      ${button('export', 'Export data', 'download')}</div>
    </section>`;
}

function render({ refocus = true } = {}) {
  const old = document.activeElement;
  const oldIndex = old?.dataset.action ? Array.from(main.querySelectorAll('[data-action]')).indexOf(old) : -1;
  renderShell();
  if (tool !== 'graph' && graphController) {
    graphController.destroy();
    graphController = undefined;
  }
  if (tool === 'graph') {
    if (graphController) graphController.refresh();
    else {
      main.innerHTML = documentGraphView();
      graphController = mountDocumentGraph(main.firstElementChild, documentGraph, graphViewState, () => state);
    }
  } else if (journalDate) {
    main.innerHTML = journalView();
  } else if (tool === 'agenda') {
    const dates = agendaDates(toolDates.agenda, agendaRange);
    main.innerHTML = agendaView(state, toolDates.agenda, agendaRange, agendaType, googleSync.view(dates));
  } else if (tool === 'reset') {
    main.innerHTML = resetView(state, toolDates.reset);
  } else if (tool === 'routines') {
    main.innerHTML = routinesView(state, toolDates.routines);
  } else if (tool === 'find') {
    main.innerHTML = searchView(state, journalFilters);
  } else if (tool === 'inbox') {
    main.innerHTML = inboxView(state);
  } else if (tool === 'review') {
    main.innerHTML = monthlyReviewView(state, toolDates.review);
  } else if (page === 'week') {
    const sectionTitle = selected === today() ? 'Today’s dashboard' : dateLabel(fromKey(selected), { weekday: 'long' }) + '’s dashboard';
    main.innerHTML = `${hero()}${weekCalendar()}
      <div class="dashboard-head"><div><h2>${sectionTitle}</h2><p>${fullDate(selected)}</p></div>
      ${button('edit-layout', 'Edit layout', 'edit', { kind: 'outline' })}</div>${cardGrid()}`;
  } else if (page === 'edit') {
    main.innerHTML = layoutEditor();
  } else {
    const current = pages[page];
    main.innerHTML = `${header(current.title, current.description, current.icon)}${page === 'goals' ? goalSpotlight() : ''}
      <div class="dashboard-head"><h2>Dashboard</h2><div class="tool-actions">
      ${page === 'notes' ? actionLink(graphHref, 'Document Graph', 'graph') : ''}
      ${page === 'notes' ? actionLink('#notes/find', 'Search &amp; favorites', 'search') : ''}
      ${page === 'goals' ? actionLink('#week/review', 'Monthly Review', 'chart') : ''}
      ${button('edit-layout', 'Edit layout', 'edit', { kind: 'outline' })}</div></div>${cardGrid()}`;
  }
  if (refocus && oldIndex >= 0) {
    const target = Array.from(main.querySelectorAll('[data-action]')).find(element => {
      const keys = Object.keys(old.dataset);
      return keys.every(key => element.dataset[key] === old.dataset[key]);
    });
    target?.focus({ preventScroll: true });
  }
}

function route(focus = false) {
  const routeName = location.hash.slice(1);
  const guidedRoute = /^notes\/guided(?:\/(\d{4}-\d{2}-\d{2})(?:\/(\d+))?)?$/.exec(routeName);
  const weekTool = /^week\/(agenda|reset|routines|review)$/.exec(routeName);
  const notesTool = /^notes\/(find|inbox|graph)$/.exec(routeName);
  const doc = parseDocumentRoute(routeName);
  if (documentDialogRoute && documentDialogRoute !== routeName) {
    documentDialogRoute = undefined;
    if (dialog.open) dialog.close();
  }
  tool = doc ? 'graph' : weekTool?.[1] ?? notesTool?.[1];
  if (weekTool) toolDates[tool] ??= tool === 'review' ? today() : selected;
  page = Object.hasOwn(pages, routeName) ? routeName : 'week';
  journalDate = guidedRoute ? guidedDate(guidedRoute[1] || today()) : null;
  if (journalDate || notesTool || doc) page = 'notes';
  render({ refocus: false });
  if (tool === 'agenda') googleSync.refresh();
  if (focus) {
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
    if (guidedRoute?.[2]) $('#guided-exercise-' + guidedRoute[2])?.scrollIntoView({ block: 'start' });
  }
  if (doc) {
    if (state.items[doc.kind].some(item => item.id === doc.id)) {
      documentDialogRoute = routeName;
      entryDialog(doc.kind, doc.id);
    } else {
      history.replaceState(null, '', graphHref);
      flash('This document is no longer available.');
    }
  }
}

const fields = {
  title: { label: 'Title', placeholder: 'Give it a name', required: true, max: 90 },
  date: { label: 'Date', type: 'date', required: true },
  endDate: { label: 'Ends on (optional)', type: 'date' },
  time: { label: 'Time (optional)', type: 'time' },
  weekdays: { label: 'Repeat on', type: 'weekday-picker' },
  routineCategory: { label: 'Category', choices: routineCategories },
  priority: { label: 'Category', choices: ['Personal', 'Errands', 'School', 'Work', 'Other'] },
  course: { label: 'Course', placeholder: 'e.g. English', required: true, max: 55 },
  meal: { label: 'Meal', choices: ['Breakfast', 'Lunch', 'Dinner', 'Snack'] },
  minutes: { label: 'Minutes', type: 'number', min: 1, maxValue: 1440, required: true },
  body: { label: 'Details', type: 'textarea', max: 10000 },
  author: { label: 'Author', max: 90 },
  progressPages: { label: 'Pages read', type: 'number', min: 0, maxValue: 100000, required: true, initial: 0 },
  targetPages: { label: 'Total pages', type: 'number', min: 1, maxValue: 100000, required: true },
  schedule: { label: 'Schedule', placeholder: 'e.g. Mon & Wed at 10', max: 100 },
  target: { label: 'Target', type: 'number', min: 0.01, maxValue: 1000000, step: 0.01, required: true },
  progress: { label: 'Progress so far', type: 'number', min: 0, maxValue: 1000000, step: 0.01, required: true, initial: 0 },
  unit: { label: 'Unit', placeholder: 'e.g. books', max: 40 },
  direction: { label: 'Type', choices: ['Expense', 'Income'] },
  amount: { label: 'Amount (USD)', type: 'number', min: 0.01, maxValue: 100000000, step: 0.01, required: true },
  pet: { label: 'Pet name', max: 45 },
  name: { label: 'Display name', placeholder: 'Your first name or nickname', max: 45 },
  avatar: { label: 'Profile icon', choices: ['✿', '🌱', '🐈', '🌙', '🍓', '🦋', '⭐'] },
  waterGoal: { label: 'Glasses per day', type: 'number', min: 1, maxValue: 24, required: true },
  nextStep: { label: 'Next step', placeholder: 'One small action you can take', max: 90 },
  increment: { label: 'Amount to add', type: 'number', min: 0.01, maxValue: 1000000, step: 0.01, required: true, initial: 1 },
};

function options(choices, current) {
  const pairs = Array.isArray(choices) ? choices.map(value => [value, value]) : Object.entries(choices);
  return pairs.map(([value, label]) => `<option value="${escape(value)}" ${String(current) === String(value) ? 'selected' : ''}>${escape(label)}</option>`).join('');
}

function field(key, value, label) {
  const spec = fields[key];
  if (spec.type === 'weekday-picker') {
    return `<fieldset class="weekday-picker"><legend>${spec.label}</legend><div>
      ${weekdays.map((day, index) => `<label><input name="weekdays" type="checkbox" value="${index}"
        ${value.includes(index) ? 'checked' : ''}>${day}</label>`).join('')}</div>
      <p class="form-error" id="routine-days-error" role="alert"></p>
    </fieldset>`;
  }
  const initial = escape(value ?? spec.initial ?? '');
  let input;
  if (spec.choices) {
    input = `<select name="${key}">${options(spec.choices, value)}</select>`;
  } else if (spec.type === 'textarea') {
    input = `<textarea name="${key}" rows="5" maxlength="${spec.max}">${initial}</textarea>`;
  } else {
    const limits = spec.type === 'number'
      ? `min="${spec.min}" max="${spec.maxValue}" step="${spec.step || 1}"`
      : spec.type === 'date' ? 'min="1900-01-01" max="9999-12-31"' : `maxlength="${spec.max || 120}"`;
    input = `<input name="${key}" type="${spec.type || 'text'}" value="${initial}" ${limits}
      placeholder="${escape(spec.placeholder || '')}" ${spec.required ? 'required' : ''} ${key === 'title' ? 'autofocus' : ''}>`;
  }
  return `<label class="form-field"><span>${label || spec.label}</span>${input}</label>`;
}

function openDialog(title, contents) {
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${title}</h2>${iconButton('close', 'Close dialog', 'close')}</div>${contents}`;
  if (!dialog.open) dialog.showModal();
  else (dialog.querySelector('[autofocus]') || dialog.querySelector('input, select, textarea, button'))?.focus();
}

function saveForm(contents, submit, attributes = '', remove = false) {
  return `<form ${attributes}><div class="form-fields">${contents}</div>
    <div class="dialog-foot">
      ${remove ? button('remove', 'Delete', null, { kind: 'danger' }) : ''}
      ${button('close', 'Cancel', null, { kind: 'outline' })}<button type="submit" class="button primary">${submit}</button>
    </div></form>`;
}

function entryDialog(key, id, captureId) {
  const card = cards[key];
  const item = state.items[key].find(entry => entry.id === id);
  const capture = state.items.inbox.find(entry => entry.id === captureId);
  if (captureId && !capture) {
    dialog.close();
    render();
    flash('This thought is no longer in the inbox.');
    return;
  }
  const defaultDate = toolDates[tool] ?? (page === 'week' ? selected : today());
  const defaults = { date: defaultDate, weekdays: [(fromKey(defaultDate).getDay() + 6) % 7], title: capture?.title, body: capture?.body };
  const inputs = card.fields.map(name => {
    const value = item?.[name] ?? defaults[name];
    const fieldLabel = key === 'homework' && name === 'date' ? 'Due date'
      : key === 'routines' && name === 'date' ? 'Starts on'
      : key === 'journal' && name === 'body' ? 'Your thoughts' : undefined;
    return field(name, value, fieldLabel);
  }).join('');
  const linkHint = key === 'notes' || key === 'journal'
    ? '<p class="graph-editor-hint">Use <code>[[Document title]]</code> in your writing to connect documents in the graph.</p>'
    : '';
  const title = (capture ? 'Move to ' : item ? 'Edit ' : 'New ') + card.singular;
  const submit = capture ? 'Create ' + card.singular : item ? 'Save changes' : 'Add ' + card.singular;
  const move = key === 'appointments' && item && googleSync.canCreate() ? button('google-move-local', 'Move to Google Calendar', 'calendar',
    { kind: 'outline', data: `data-id="${escape(id)}"` }) : '';
  openDialog(title, saveForm(inputs + linkHint + move + (capture ? '<p id="conversion-error" class="form-error" role="alert"></p>' : ''), submit,
    `data-form="entry" data-card="${key}" data-id="${escape(id)}" data-capture-id="${escape(captureId)}"`, Boolean(item)));
}

function organizeDialog(id) {
  const item = state.items.inbox.find(entry => entry.id === id);
  if (!item) return;
  openDialog('Organize this thought', `<p class="inbox-dialog-title">${escape(item.title)}</p>
    <div class="quick-options">${Object.entries(inboxDestinations).map(([key, label]) =>
      button('inbox-destination', label, cards[key].icon, { kind: 'outline', data: `data-card="${key}" data-id="${escape(id)}"` })
    ).join('')}</div>`);
}

function quickAdd() {
  openDialog('Quick add', `<div class="quick-options">${Object.entries(cards).filter(([, card]) => card.add).map(([key, card]) =>
    `<button type="button" class="quick-option tone-${card.color}" data-action="entry" data-card="${key}"><span class="card-icon">${icon(card.icon, 19)}</span> ${card.singular}</button>`).join('')}</div>`);
}

function changeLayout(key, patch, target = page) {
  state.layouts[target] = layoutFor(state, target).map(entry => entry.key === key ? { ...entry, ...patch } : entry);
  save();
}

function cardOptions(key) {
  const layout = layoutFor(state, page).find(entry => entry.key === key);
  const heightOptions = { ...heights };
  if (!Object.hasOwn(heightOptions, layout.height)) heightOptions[layout.height] = layout.height + ' px';
  openDialog(cards[key].title + ' layout', `<form data-form="size" data-card="${key}"><div class="form-fields">
    <label class="form-field"><span>Width</span><select name="width">${options(widths, layout.width)}</select></label>
    <label class="form-field"><span>Height</span><select name="height">${options(heightOptions, layout.height)}</select></label>
    </div><div class="dialog-foot">
    ${button('hide-card', 'Hide card', null, { kind: 'danger', data: `data-card="${key}"` })}
    ${button('close', 'Cancel', null, { kind: 'outline' })}
    <button class="button primary" type="submit">Save size</button></div></form>`);
}

function finish(message) {
  if (dialog.open) dialog.close();
  save();
  render();
  if (localAvailable && message) flash(message);
}

function downloadFile(contents, format, name) {
  const blob = new Blob([contents], { type: format });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportData() {
  downloadFile(JSON.stringify(state, null, 2), 'application/json', 'daybloom-' + today() + '.json');
}

function calendarExportDialog() {
  const dates = agendaDates(toolDates.agenda, agendaRange);
  exportSelection = calendarEvents(state.items, dates, agendaType);
  if (exportSelection.length) openDialog('Calendar export', calendarExportView(exportSelection));
  else openDialog('Calendar export', '<p>There are no entries to export in this calendar view.</p>');
}

function captureThought(form) {
  const input = form.elements.thought;
  const title = input.value.trim();
  if (!title) return;
  state.items.inbox.unshift({ title, id: crypto.randomUUID(), date: today() });
  input.value = '';
  finish('Saved to your inbox.');
  if (form.id === 'inbox-capture-form') $('#inbox-capture-form input').focus();
}

function restoreDialog() {
  pendingBackup = undefined;
  openDialog('Restore a backup', `<div class="form-fields">
    <p>Choose a Daybloom export to preview its entries and layouts.</p>
    <label class="form-field"><span>Daybloom backup file</span><input id="backup-file" type="file" accept=".json,application/json"></label>
    <p class="form-error" id="backup-error" role="alert"></p>
    <div id="backup-preview"></div>
  </div>`);
}

function previewBackup(backup) {
  const { entries, reflections, layouts } = backupCounts(backup);
  $('#backup-preview').innerHTML = `<form data-form="restore">
    <div class="backup-summary">
      <span><strong>${entries}</strong> planner entries</span>
      <span><strong>${reflections}</strong> guided reflections</span>
      <span><strong>${layouts}</strong> custom layouts</span>
    </div>
    <p class="muted">Restoring replaces the data saved in this browser. You can export its current data first.</p>
    <p id="restore-error" class="form-error" role="alert"></p>
    <div class="dialog-foot backup-actions">
      ${button('export', 'Export current data', 'download', { kind: 'outline' })}
      <button type="submit" class="button primary">Restore this backup</button>
    </div>
  </form>`;
}

function updateSearch() {
  const form = $('#journal-search');
  const values = new FormData(form);
  Object.assign(journalFilters, {
    query: values.get('query'), date: values.get('date'), mode: values.get('mode'), favorites: values.has('favorites'),
  });
  $('#journal-results').innerHTML = journalResults(state, journalFilters);
}

$('#quick-add').addEventListener('click', quickAdd);
$('#capture').addEventListener('submit', (event) => {
  event.preventDefault();
  captureThought(event.currentTarget);
});
let ignoreResizeClickUntil = 0;
document.addEventListener('click', (event) => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const { action, card, id, date } = control.dataset;
  switch (action) {
    case 'close':
      dialog.close();
      break;
    case 'today':
      selected = today();
      render();
      break;
    case 'week-back':
    case 'week-forward':
      selected = dateKey(shift(fromKey(selected), action === 'week-back' ? -7 : 7));
      render();
      break;
    case 'day':
      selected = date;
      render();
      break;
    case 'tool-prev':
    case 'tool-next':
      toolDates[tool] = adjacentAgendaDate(toolDates[tool], tool === 'agenda' ? agendaRange : tool === 'review' ? 'month' : 'week',
        action === 'tool-prev' ? -1 : 1);
      render();
      break;
    case 'tool-today':
      toolDates[tool] = today();
      render();
      break;
    case 'agenda-range':
      agendaRange = control.dataset.range;
      render();
      break;
    case 'agenda-day':
      toolDates.agenda = date;
      agendaRange = 'day';
      render();
      break;
    case 'reset-move': {
      const item = state.items.todos.find(entry => entry.id === id);
      const bounds = weekBounds(toolDates.reset);
      if (!item || item.done || item.date > bounds.end) break;
      item.date = bounds.following;
      delete item.example;
      finish('Moved to ' + shortDate(bounds.following) + '.');
      break;
    }
    case 'routine-toggle': {
      const routine = state.items.routines.find(entry => entry.id === id);
      if (!routine || !isCalendarDate(date)) break;
      const done = routineDone(routine, date);
      if (!done && !routineOccurs(routine, date)) break;
      const completed = routine.completedDates ?? [];
      routine.completedDates = done ? completed.filter(day => day !== date) : [...completed, date];
      finish();
      break;
    }
    case 'journal-favorite': {
      const kind = control.dataset.kind;
      const [key, sourcePage] = id.split('/');
      const valid = kind === 'guided' ? validGuidedEntry(key, sourcePage)
        : state.items.journal.some(item => item.id === id);
      if (!valid) break;
      const favorites = state.journalFavorites[kind];
      const wasFavorite = favorites[id] === true;
      if (wasFavorite) delete favorites[id];
      else favorites[id] = true;
      finish(wasFavorite ? 'Removed from favorites.' : 'Added to favorites.');
      break;
    }
    case 'entry':
      if (card === 'appointments' && !id && googleSync.openNew(toolDates[tool] ?? selected)) break;
      entryDialog(card, id);
      break;
    case 'google-settings':
      googleSync.settingsDialog();
      break;
    case 'google-connect':
      void googleSync.connect(control);
      break;
    case 'google-disconnect':
      if (agendaType === 'google') agendaType = 'all';
      googleSync.disconnect();
      break;
    case 'google-refresh':
      googleSync.refresh();
      break;
    case 'google-event-open':
      googleSync.openRemote(id);
      break;
    case 'google-delete':
      googleSync.confirmDelete();
      break;
    case 'google-new-local':
      entryDialog('appointments');
      break;
    case 'google-move-local': {
      const item = state.items.appointments.find(entry => entry.id === id);
      if (item) googleSync.openNew(item.date, item);
      break;
    }
    case 'inbox-organize':
      organizeDialog(id);
      break;
    case 'inbox-destination':
      entryDialog(card, undefined, id);
      break;
    case 'calendar-export':
      calendarExportDialog();
      break;
    case 'select-goal':
      selectedGoal = id;
      render();
      break;
    case 'goal-progress':
      openDialog('Log goal progress', saveForm(field('increment'), 'Add progress',
        `data-form="goal-progress" data-id="${escape(id)}"`));
      break;
    case 'goal-step': {
      const goal = state.items.goals.find(item => item.id === id);
      goal.stepDone = !goal.stepDone;
      delete goal.example;
      finish();
      break;
    }
    case 'toggle': {
      const item = state.items[card].find(entry => entry.id === id);
      item.done = !item.done;
      delete item.example;
      finish();
      break;
    }
    case 'remove': {
      const form = control.closest('form');
      const { card, id } = form.dataset;
      openDialog('Delete ' + cards[card].singular + '?', saveForm('<p>This entry will be removed from your planner.</p>', 'Delete entry',
        `data-form="delete" data-card="${card}" data-id="${escape(id)}"`));
      break;
    }
    case 'water-down':
    case 'water-up': {
      const day = page === 'week' ? selected : today();
      state.water[day] = clamp((state.water[day] || 0) + (action === 'water-up' ? 1 : -1), 0, 999);
      if (day === state.waterExampleDay) state.waterExampleDay = null;
      finish();
      break;
    }
    case 'water-goal':
      openDialog('Daily water goal', saveForm(field('waterGoal', state.waterGoal), 'Save goal', 'data-form="water"'));
      break;
    case 'profile-edit':
      openDialog('Edit profile', saveForm(field('name', state.profile.name) + field('avatar', state.profile.avatar), 'Save profile', 'data-form="profile"'));
      break;
    case 'card-options':
      if (!control.classList.contains('resize-handle') || performance.now() > ignoreResizeClickUntil) cardOptions(card);
      break;
    case 'hide-card':
      changeLayout(card, { hidden: true });
      finish('Card hidden. You can show it again in Edit.');
      break;
    case 'edit-layout':
      editPage = page;
      location.hash = 'edit';
      break;
    case 'move-up':
    case 'move-down': {
      const layout = layoutFor(state, editPage);
      const index = layout.findIndex(entry => entry.key === card);
      const other = index + (action === 'move-up' ? -1 : 1);
      [layout[index], layout[other]] = [layout[other], layout[index]];
      state.layouts[editPage] = layout;
      finish();
      break;
    }
    case 'reset-layout':
      delete state.layouts[editPage];
      finish('Default layout restored.');
      break;
    case 'clear-examples':
      for (const [key, entries] of Object.entries(state.items)) {
        state.items[key] = entries.filter(entry => !entry.example);
      }
      if (state.waterExampleDay) delete state.water[state.waterExampleDay];
      state.waterExampleDay = null;
      state.hasExamples = false;
      finish('Example entries removed.');
      break;
    case 'export':
      exportData();
      break;
    case 'restore':
      restoreDialog();
      break;
  }
});

main.addEventListener('change', (event) => {
  const control = event.target;
  if (control.id === 'tool-date' && control.reportValidity() && isCalendarDate(control.value)) {
    toolDates[tool] = control.value;
    render();
    $('#tool-date').focus();
  }
  if (control.id === 'agenda-type') {
    agendaType = control.value;
    render();
    $('#agenda-type').focus();
  }
  if (control.form?.id === 'journal-search') updateSearch();
  if (control.dataset.resetCheck !== undefined) {
    const { start } = weekBounds(toolDates.reset);
    const reset = resetFor(state, start);
    reset.checks[Number(control.dataset.resetCheck)] = control.checked;
    state.weeklyResets[start] = reset;
    save();
  }
  if (control.id === 'guided-date' && control.reportValidity()) {
    location.hash = guidedHref(control.value);
  }
  if (control.id === 'guided-saved' && control.value) {
    location.hash = guidedHref(control.value);
  }
  if (control.id === 'edit-page') {
    editPage = control.value;
    render();
    $('#edit-page').focus();
  }
  if (control.dataset.layout) {
    const key = control.dataset.card;
    const patch = control.dataset.layout === 'width' ? { width: control.value } : { hidden: !control.checked };
    changeLayout(key, patch, editPage);
    if (!localAvailable) renderShell();
  }
});

function updateJournalStatus(refreshDates = true) {
  if (refreshDates) {
    const dates = Object.keys(state.guidedResponses).sort();
    $('#guided-count').textContent = dates.length + ' of ' + guidedLength + ' days with entries';
    $('#guided-completion').innerHTML = progressBar(dates.length, guidedLength, 'Days with journal entries');
    const savedDays = $('#guided-saved');
    savedDays.disabled = dates.length === 0;
    savedDays.replaceChildren(
      new Option(dates.length ? 'Choose a date' : 'No saved days yet', ''),
      ...dates.map(key => new Option(shortDate(key) + ' · Day ' + guidedDay(key).day, key))
    );
  }
  const status = $('#guided-save-state span');
  const message = localAvailable ? 'Saved on this device' : 'Changes are temporary in this browser.';
  if (status.textContent !== message) status.textContent = message;
}

main.addEventListener('input', (event) => {
  const input = event.target;
  if (input.form?.id === 'journal-search' && input.name === 'query') updateSearch();
  if (input.dataset.resetPriority !== undefined) {
    const { start } = weekBounds(toolDates.reset);
    const reset = resetFor(state, start);
    reset.priorities[Number(input.dataset.resetPriority)] = input.value;
    state.weeklyResets[start] = reset;
    save();
  }
  const sourcePage = input.dataset.journalPage;
  if (!journalDate || !sourcePage) return;
  const hadEntry = Object.hasOwn(state.guidedResponses, journalDate);
  const replies = state.guidedResponses[journalDate] ?? {};
  const response = event.target.value;
  if (response.trim()) replies[sourcePage] = response;
  else delete replies[sourcePage];
  if (Object.keys(replies).length) state.guidedResponses[journalDate] = replies;
  else delete state.guidedResponses[journalDate];
  save();
  updateJournalStatus(hadEntry !== Object.hasOwn(state.guidedResponses, journalDate));
});

main.addEventListener('submit', (event) => {
  if (event.target.id === 'journal-search') {
    event.preventDefault();
    updateSearch();
  }
  if (event.target.id === 'inbox-capture-form') {
    event.preventDefault();
    captureThought(event.target);
  }
});

dialog.addEventListener('change', async (event) => {
  const input = event.target;
  if (input.id === 'calendar-select-all' || input.name === 'events') {
    const checkboxes = [...dialog.querySelectorAll('input[name="events"]')];
    const all = $('#calendar-select-all');
    if (input === all) checkboxes.forEach(checkbox => { checkbox.checked = all.checked; });
    const selected = checkboxes.filter(checkbox => checkbox.checked).length;
    all.checked = selected === checkboxes.length;
    all.indeterminate = selected > 0 && !all.checked;
    $('#calendar-selection-count').textContent = selected + ' selected';
    dialog.querySelector('button[type="submit"]').disabled = selected === 0;
  }
  if (input.id !== 'backup-file') return;
  const file = input.files[0];
  pendingBackup = undefined;
  $('#backup-preview').replaceChildren();
  $('#backup-error').textContent = '';
  if (!file) return;
  try {
    if (file.size > 12 * 1024 * 1024) throw new Error('Choose a Daybloom export smaller than 12 MB.');
    const contents = await file.text();
    if (!input.isConnected || file !== input.files[0]) return;
    pendingBackup = parseBackup(contents);
    previewBackup(pendingBackup);
  } catch (error) {
    if (input.isConnected && file === input.files[0]) $('#backup-error').textContent = error.message;
  }
});

dialog.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.dataset.form?.startsWith('google-')) {
    void googleSync.submit(form);
    return;
  }
  const { card, id, captureId } = form.dataset;
  const data = new FormData(form);
  switch (form.dataset.form) {
    case 'calendar-export': {
      const selected = new Set(data.getAll('events'));
      const events = exportSelection.filter(entry => selected.has(entry.id));
      if (events.length) downloadFile(exportICalendar(events), 'text/calendar;charset=utf-8', 'daybloom-calendar-' + today() + '.ics');
      break;
    }
    case 'entry': {
      const updates = {};
      for (const key of cards[card].fields) {
        const spec = fields[key];
        if (spec.type === 'weekday-picker') {
          updates[key] = data.getAll(key).map(Number);
          if (!updates[key].length) {
            $('#routine-days-error').textContent = 'Choose at least one day for this routine.';
            form.querySelector('input[name="weekdays"]')?.focus();
            return;
          }
          continue;
        }
        const input = form.elements[key];
        const value = String(data.get(key)).trim();
        if (spec.required && value === '') {
          input.setCustomValidity('Enter a value for ' + spec.label.toLowerCase() + '.');
          input.reportValidity();
          input.addEventListener('input', () => input.setCustomValidity(''), { once: true });
          return;
        }
        updates[key] = spec.type === 'number' ? Number(value) : value;
      }
      if (card === 'routines' && updates.endDate && updates.endDate < updates.date) {
        const input = form.elements.endDate;
        input.setCustomValidity('Choose an end date on or after the start date.');
        input.reportValidity();
        for (const name of ['date', 'endDate']) {
          form.elements[name].addEventListener('input', () => input.setCustomValidity(''), { once: true });
        }
        return;
      }
      if (card === 'reading' && updates.progressPages > updates.targetPages) {
        const input = form.elements.progressPages;
        input.setCustomValidity('Pages read cannot exceed total pages.');
        input.reportValidity();
        for (const name of ['progressPages', 'targetPages']) {
          form.elements[name].addEventListener('input', () => input.setCustomValidity(''), { once: true });
        }
        return;
      }
      const existing = state.items[card].find(entry => entry.id === id);
      if (existing) {
        if (card === 'goals' && existing.nextStep !== updates.nextStep) existing.stepDone = false;
        if (card === 'goals') recordGoalProgress(existing, updates.progress, today());
        Object.assign(existing, updates);
        delete existing.example;
      } else {
        const newId = crypto.randomUUID();
        const entry = { ...updates, id: newId, date: updates.date || today() };
        if (captureId) {
          const updated = convertCapture(state.items, captureId, card, entry);
          if (!updated) {
            $('#conversion-error').textContent = 'This thought is no longer in the inbox.';
            break;
          }
          try {
            localStorage.setItem(storageKey, JSON.stringify({ ...state, items: updated }));
          } catch {
            $('#conversion-error').textContent = 'The change could not be saved. Your thought is still in the inbox.';
            break;
          }
          state.items = updated;
          localAvailable = true;
          dialog.close();
          render();
          flash('Moved to ' + cards[card].title + '.');
          break;
        }
        state.items[card].unshift(entry);
        if (card === 'goals') selectedGoal = newId;
      }
      if (page === 'week' && ['todos', 'meals'].includes(card)) selected = updates.date;
      finish(existing ? 'Changes saved.' : 'Added to your planner.');
      break;
    }
    case 'delete':
      state.items[card] = state.items[card].filter(entry => entry.id !== id);
      if (card === 'journal') delete state.journalFavorites.unguided[id];
      finish('Entry deleted.');
      break;
    case 'restore':
      if (!pendingBackup) break;
      try {
        localStorage.setItem(storageKey, JSON.stringify(pendingBackup));
      } catch {
        $('#restore-error').textContent = 'There isn’t enough browser storage to restore this backup.';
        break;
      }
      state = pendingBackup;
      pendingBackup = undefined;
      localAvailable = true;
      dialog.close();
      render();
      flash('Planner backup restored.');
      break;
    case 'profile':
      state.profile = { name: String(data.get('name')).trim(), avatar: data.get('avatar') };
      finish('Profile saved.');
      break;
    case 'size':
      changeLayout(card, { width: data.get('width'), height: Number(data.get('height')) });
      finish('Card size saved.');
      break;
    case 'water':
      state.waterGoal = Number(data.get('waterGoal'));
      finish('Daily goal saved.');
      break;
    case 'goal-progress': {
      const goal = state.items.goals.find(item => item.id === id);
      if (!goal) {
        dialog.close();
        flash('This goal was removed in another tab.');
        return;
      }
      recordGoalProgress(goal, Math.round((goal.progress + Number(data.get('increment'))) * 100) / 100, today());
      delete goal.example;
      finish('Goal progress updated.');
      break;
    }
  }
});

let drag;
main.addEventListener('pointerdown', (event) => {
  const handle = event.target.closest('.resize-handle');
  if (!handle || event.button !== 0) return;
  const card = handle.closest('.card');
  const layout = layoutFor(state, page).find(entry => entry.key === card.dataset.key);
  drag = {
    handle, card, layout, pointer: event.pointerId, page,
    x: event.clientX, y: event.clientY, originalHeight: card.offsetHeight,
    height: layout.height, width: layout.width, moved: false,
  };
  handle.setPointerCapture(event.pointerId);
});

main.addEventListener('pointermove', (event) => {
  if (!drag || drag.pointer !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 6 && !drag.moved) return;
  drag.moved = true;
  if (Math.abs(dy) >= 6 || drag.height !== drag.layout.height) {
    drag.height = clamp(Math.round(drag.originalHeight + dy), 215, 680);
    drag.card.style.setProperty('--card-height', drag.height + 'px');
  }
  if (window.matchMedia('(min-width: 641px)').matches) {
    const choices = Object.keys(widths);
    const steps = Math.sign(dx) * Math.floor(Math.abs(dx) / 90);
    drag.width = choices[clamp(choices.indexOf(drag.layout.width) + steps, 0, choices.length - 1)];
    drag.card.dataset.width = drag.width;
  }
});

function endResize(event) {
  if (!drag || drag.pointer !== event.pointerId) return;
  const { card, layout, height, width, moved, page: dragPage } = drag;
  drag = null;
  if (!moved) return;
  ignoreResizeClickUntil = performance.now() + 450;
  if (event.type === 'pointercancel') {
    card.dataset.width = layout.width;
    if (layout.height) card.style.setProperty('--card-height', layout.height + 'px');
    else card.style.removeProperty('--card-height');
    return;
  }
  changeLayout(layout.key, { width, height }, dragPage);
  if (localAvailable) flash('Card size saved.');
}
main.addEventListener('pointerup', endResize);
main.addEventListener('pointercancel', endResize);

window.addEventListener('hashchange', () => route(true));
dialog.addEventListener('close', () => {
  if (dialog.open || !documentDialogRoute || location.hash.slice(1) !== documentDialogRoute) return;
  documentDialogRoute = undefined;
  history.replaceState(null, '', graphHref);
});
window.addEventListener('storage', (event) => {
  if (event.key !== storageKey || !event.newValue) return;
  try {
    state = hydrateState(JSON.parse(event.newValue));
    if (journalDate) {
      const replies = state.guidedResponses[journalDate] ?? {};
      for (const input of main.querySelectorAll('[data-journal-page]')) {
        if (input !== document.activeElement) input.value = replies[input.dataset.journalPage] ?? '';
      }
      updateJournalStatus();
    } else {
      render();
    }
  } catch {
    flash('Could not load planner changes from another tab.');
  }
});
route();
