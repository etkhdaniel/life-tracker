import { dateKey } from './planner.js';
import { appointmentGoogleDates, calendarWritable, googleCalendarApi, googleDateFields, googleEventDisplay, googleEventEditable,
  loadGoogleIdentity, newGoogleEventId, readGoogleSettings, requestGoogleAccess, saveGoogleSettings, validGoogleClientId } from './google-calendar.js';
import { button, escape } from './ui.js';

export function setupGoogleSync({ dialog, openDialog, redraw, notify, agendaDates, onMove }) {
  let settings = readGoogleSettings(localStorage);
  let identity, connection, editor, loading, snapshot, requested, lastRefresh, problem;
  let calendars = [];
  let revision = 0;

  const active = () => Boolean(connection?.validUntil > Date.now());
  const shownCalendars = () => calendars.filter(calendar => settings.calendarIds.includes(calendar.id));
  const target = () => shownCalendars().find(calendar => calendarWritable(calendar) && calendar.id === settings.target);
  const status = () => active() ? problem || (loading ? 'Syncing Google Calendar…' : lastRefresh ? 'Google Calendar synced' : 'Google Calendar connected')
    : connection ? 'Google Calendar session expired. Reconnect to sync.' : 'Connect a Google account to see and edit its events here.';

  function saveSettings(value) {
    saveGoogleSettings(localStorage, value);
    settings = value;
  }

  function resetList() {
    revision++;
    loading?.abort();
    loading = undefined;
    requested = snapshot = lastRefresh = problem = undefined;
  }

  function sync(visibleDates, force = false) {
    if (!visibleDates?.length || !active()) return Promise.resolve();
    const key = visibleDates[0] + '/' + visibleDates.at(-1);
    if (loading && requested === key) return Promise.resolve();
    if (!force && key === requested) return Promise.resolve();
    loading?.abort();
    const controller = new AbortController();
    const current = revision;
    const api = googleCalendarApi(connection.token);
    loading = controller;
    requested = key;
    problem = undefined;
    return Promise.allSettled(shownCalendars().map(calendar => api.listEvents(calendar, visibleDates, controller.signal)))
      .then(results => {
        if (loading !== controller || current !== revision) return;
        loading = undefined;
        const failures = results.filter(result => result.status === 'rejected');
        if (failures.some(result => result.reason.status === 401)) {
          connection.validUntil = 0;
          snapshot = undefined;
        } else if (failures.length) {
          if (failures.length < results.length) {
            snapshot = { key, entries: results.flatMap(result => result.status === 'fulfilled' ? result.value : []) };
          }
          problem = failures.length === results.length ? failures[0].reason.message : 'Some calendars could not refresh. Try Sync now.';
        } else {
          snapshot = { key, entries: results.flatMap(result => result.value) };
          lastRefresh = Date.now();
          problem = undefined;
        }
        if (agendaDates() && !dialog.open) redraw();
      });
  }

  function view(dates) {
    const key = dates[0] + '/' + dates.at(-1);
    void sync(dates);
    return { active: active(), status: status(), entries: active() && snapshot?.key === key ? snapshot.entries : [] };
  }

  function connectControls() {
    const allowed = shownCalendars();
    return `<form data-form="google-calendars" class="google-sync-form">
      <fieldset class="weekday-picker"><legend>Calendars to show in Daybloom</legend><div>
      ${calendars.map(calendar => `<label>
        <input type="checkbox" name="googleCalendar" value="${escape(calendar.id)}" ${settings.calendarIds.includes(calendar.id) ? 'checked' : ''}>
        ${escape(calendar.summaryOverride || calendar.summary || calendar.id)}
      </label>`).join('')}</div></fieldset>
      <label class="form-field"><span>Default calendar for new appointments</span>
        <select name="target"><option value="">Save locally by default</option>
        ${calendars.filter(calendarWritable).map(calendar =>
          `<option value="${escape(calendar.id)}" ${calendar.id === settings.target ? 'selected' : ''}>
          ${escape(calendar.summaryOverride || calendar.summary || calendar.id)}</option>`).join('')}
        </select></label>
      <p class="form-error" role="alert"></p>
      <div class="dialog-foot">
        ${button('google-disconnect', 'Disconnect', null, { kind: 'outline' })}
        <button class="button primary" type="submit">Save calendars</button>
      </div>
      ${allowed.length ? '' : '<p class="muted">Choose a calendar to show its events.</p>'}
    </form>`;
  }

  function settingsDialog(message = '') {
    const setup = `<form data-form="google-client" class="google-sync-form">
      <label class="form-field"><span>Google OAuth client ID</span>
        <input name="clientId" value="${escape(settings.clientId)}" placeholder="Ends in .apps.googleusercontent.com" required>
      </label>
      <p class="muted">Use a Web application client with <strong>${escape(location.origin)}</strong> as an authorized JavaScript origin.</p>
      <p class="form-error" role="alert"></p>
      <div class="dialog-foot"><a class="button outline" href="https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid" target="_blank" rel="noopener noreferrer">Google setup guide</a>
      <button type="submit" class="button primary">Save client ID</button></div>
    </form>`;
    openDialog('Google Calendar sync', `<div class="google-sync-settings">
      <p class="page-description">Events refresh automatically while this calendar is open and connected.</p>
      <p class="page-description">Daybloom uses your calendar list and event details to show and edit your schedule. <a class="privacy-link" href="./privacy.html" target="_blank" rel="noopener noreferrer">Privacy policy</a></p>
      <p id="google-connection-status" role="status">${escape(message || status())}</p>
      ${active() ? connectControls() : settings.clientId
        ? button('google-connect', connection ? 'Reconnect Google Calendar' : 'Connect Google Calendar', 'calendar', { kind: 'primary', disabled: !identity })
        : setup}
      ${settings.clientId && !active() ? `<details><summary>OAuth client setup</summary>${setup}</details>` : ''}
    </div>`);
    if (!active() && settings.clientId && !identity) {
      loadGoogleIdentity().then(value => {
        identity = value;
        const control = dialog.querySelector('[data-action="google-connect"]');
        if (control) control.disabled = false;
      }, error => {
        const status = dialog.querySelector('#google-connection-status');
        if (status) status.textContent = error.message;
      });
    }
  }

  async function connect(trigger) {
    if (!identity || !settings.clientId) return;
    const clientId = settings.clientId;
    trigger.disabled = true;
    const label = dialog.querySelector('#google-connection-status');
    label.textContent = 'Waiting for Google sign-in…';
    try {
      const access = await requestGoogleAccess(identity, clientId);
      const discovered = await googleCalendarApi(access.token).listCalendars();
      if (settings.clientId !== clientId) return;
      calendars = discovered;
      const primary = calendars.find(calendar => calendar.primary) ?? calendars[0];
      const remembered = calendars.filter(calendar => settings.calendarIds.includes(calendar.id));
      const visible = remembered.length ? remembered : primary ? [primary] : [];
      const write = visible.find(calendar => calendarWritable(calendar) && calendar.id === settings.target)
        ?? (remembered.length ? undefined : visible.find(calendarWritable));
      saveSettings({ ...settings, calendarIds: visible.map(calendar => calendar.id), target: write?.id ?? '' });
      connection = access;
      resetList();
      if (trigger.isConnected && dialog.open) settingsDialog();
      redraw();
    } catch (error) {
      if (trigger.isConnected && dialog.open) {
        trigger.disabled = false;
        label.textContent = error.message;
      }
    }
  }

  function openRemote(key) {
    const entry = snapshot?.entries.find(item => googleEventDisplay(item)?.key === key);
    if (!entry || !active()) return;
    const view = googleEventDisplay(entry);
    if (googleEventEditable(entry)) showEditor(view, { entry });
    else openDialog(escape(view.title), `<div class="google-sync-form">
      <p class="muted">${escape(view.calendarName)} · Read only in Daybloom</p>
      <p>${escape(view.location)}</p><p class="entry-preview">${escape(view.details)}</p>
      ${view.htmlLink ? `<a class="button outline" href="${escape(view.htmlLink)}" target="_blank" rel="noopener noreferrer">Open in Google Calendar</a>` : ''}
    </div>`);
  }

  function openNew(date, local) {
    const calendar = target();
    if (!active() || !calendar) return false;
    const dates = appointmentGoogleDates(local?.date ?? date, local?.time ?? '');
    const initial = { ...dates, title: local?.title ?? '', details: local?.body ?? '', location: '' };
    const id = local ? 'db' + [...new TextEncoder().encode(local.id)].map(byte => byte.toString(16).padStart(2, '0')).join('') : newGoogleEventId();
    showEditor(initial, { local, calendar, id });
    return true;
  }

  function showEditor(initial, context) {
    const creating = !context.entry;
    const calendar = context.entry?.calendar ?? context.calendar;
    editor = { ...context, initial };
    openDialog(creating ? (context.local ? 'Move appointment to Google Calendar' : 'New Google Calendar event') : 'Edit Google Calendar event', `<form data-form="google-event" class="form-fields">
      <p class="muted">${escape(calendar.summaryOverride || calendar.summary || 'Google Calendar')}${initial.recurring ? ' · This occurrence' : ''}</p>
      <label class="form-field"><span>Title</span><input name="title" value="${escape(initial.title)}" maxlength="500" required autofocus></label>
      <div class="google-event-dates">
        <label class="form-field"><span>Start date</span><input type="date" name="date" value="${initial.first ?? initial.date}" required></label>
        <label class="form-field"><span>End date</span><input type="date" name="endDate" value="${initial.endDate}" required></label>
        <label class="form-field"><span>Start time</span><input type="time" name="time" value="${initial.time}"></label>
        <label class="form-field"><span>End time</span><input type="time" name="endTime" value="${initial.endTime}"></label>
      </div>
      <p class="muted">Leave both times blank for an all-day event.</p>
      <label class="form-field"><span>Location</span><input name="location" value="${escape(initial.location)}"></label>
      <label class="form-field"><span>Details</span><textarea name="details" rows="4">
${escape(initial.details)}</textarea></label>
      <p class="form-error" role="alert"></p>
      <div class="dialog-foot">
        ${!creating ? button('google-delete', 'Delete', null, { kind: 'danger' }) : !context.local ? button('google-new-local', 'Use Daybloom only', null, { kind: 'outline' }) : ''}
        ${button('close', 'Cancel', null, { kind: 'outline' })}
        <button class="button primary" type="submit">${creating ? 'Save in Google Calendar' : 'Save changes'}</button>
      </div>
    </form>`);
  }

  function confirmDelete() {
    openDialog('Delete Google Calendar event?', `<form class="form-fields" data-form="google-delete">
      <p>Delete ${escape(editor.initial.title)} from Google Calendar and Daybloom.</p>
      <p class="form-error" role="alert"></p>
      <div class="dialog-foot">${button('close', 'Cancel', null, { kind: 'outline' })}
      <button class="button primary" type="submit">Delete event</button></div>
    </form>`);
  }

  async function submit(form) {
    const data = new FormData(form);
    const feedback = form.querySelector('.form-error');
    try {
      switch (form.dataset.form) {
        case 'google-client': {
          const clientId = data.get('clientId').trim();
          if (!validGoogleClientId(clientId)) throw new Error('Enter a Google Web application client ID.');
          saveSettings({ clientId, calendarIds: [], target: '' });
          settingsDialog();
          return;
        }
        case 'google-calendars': {
          const calendarIds = data.getAll('googleCalendar');
          if (calendars.length && !calendarIds.length) throw new Error('Choose at least one calendar.');
          const destination = data.get('target');
          if (destination && !calendarIds.includes(destination)) throw new Error('Select your default calendar in the calendars to show.');
          saveSettings({ ...settings, calendarIds, target: destination });
          resetList();
          dialog.close();
          redraw();
          return;
        }
      }

      if (!active()) throw new Error('Reconnect Google Calendar to save this event.');
      const current = editor;
      const api = googleCalendarApi(connection.token);
      const button = form.querySelector('button[type="submit"]');
      if (button.disabled) return;
      button.disabled = true;
      if (form.dataset.form === 'google-delete') {
        await api.deleteEvent(current.entry);
      } else {
        const initial = current.initial;
        const fields = Object.fromEntries(data);
        if (!fields.title.trim()) throw new Error('Enter an event title.');
        const dateChanged = fields.date !== (initial.first ?? initial.date) || fields.endDate !== initial.endDate ||
          fields.time !== initial.time || fields.endTime !== initial.endTime;
        const body = {};
        if (!current.entry || fields.title !== initial.title) body.summary = fields.title.trim();
        if (!current.entry || fields.details !== initial.details) body.description = fields.details;
        if (!current.entry || fields.location !== initial.location) body.location = fields.location;
        if (!current.entry || dateChanged) Object.assign(body, googleDateFields(fields));
        if (current.entry) {
          if (Object.keys(body).length) await api.updateEvent(current.entry, body);
        } else {
          await api.createEvent(current.calendar.id, body, current.id);
          if (current.local) onMove(current.local.id);
        }
      }
      resetList();
      if (form.isConnected && dialog.open) dialog.close();
      redraw();
      notify(form.dataset.form === 'google-delete' ? 'Deleted from Google Calendar.' : 'Saved to Google Calendar.');
    } catch (error) {
      if (error.status === 401 && connection) connection.validUntil = 0;
      if (form.isConnected) {
        feedback.textContent = error.message;
        form.querySelector('button[type="submit"]').disabled = false;
      }
    }
  }

  function disconnect() {
    const token = active() ? connection.token : undefined;
    connection = undefined;
    calendars = [];
    resetList();
    if (token) identity?.revoke(token, () => {});
    dialog.close();
    redraw();
  }

  const refresh = () => {
    if (document.hidden || dialog.open || !agendaDates()) return;
    if (active()) void sync(agendaDates(), true);
    else if (connection) redraw();
  };
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus', refresh);
  dialog.addEventListener('close', () => {
    if (active() && agendaDates() && !dialog.open) redraw();
  });
  setInterval(refresh, 60000);

  return { view, settingsDialog, connect, disconnect, openRemote, openNew, confirmDelete, submit, refresh, canCreate: () => active() && Boolean(target()) };
}
