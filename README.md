# Daybloom

Daybloom is a personal planner with six pages: My Week, Notes, School, Edit, Goals, and Me. It uses plain HTML, CSS, and JavaScript.

- Select a day to see its tasks, water, and meal log. The week view also shows homework, workouts, and journal entries.
- Use the toolbar or Quick Capture Inbox to save a thought. Open the inbox to move it into To-dos, Calendar & Agenda, or Quick notes.
- Open Guided Journal from Notes or My Week. It maps the 365 numbered days of Chanelle Garrow’s *365 Days of Self Discovery* to January 1 through December 31, 2027. Use the date picker to jump to a prompt or revisit your answers.
- Use Unguided Journal to write freely at any time. Existing journal entries remain there.
- Open Search & Favorites in Notes to find guided prompts and entries from either journal. Use a star to bookmark a prompt or entry.
- Open Document Graph in Notes to explore quick notes, unguided entries, and saved guided reflections. Type `[[Document title]]` in an entry to link it, or use Copy reference in a graph preview for a link that survives renaming. With duplicate titles, use the copied reference to choose a specific document.
- Select a node for its preview and direct document link. Switch between 2D and 3D, add a document’s connections or more nodes to the canvas, and use Refresh graph to apply changes from your local notes. Statistics cover all indexed documents, including those outside the current view.
- Open Weekly Reset from My Week to review unfinished to-dos, move them to next Monday, see next week’s deadlines, and save three priorities.
- Use Calendar & Agenda for daily, weekly, and monthly views of homework, appointments, to-dos, pet care, and routines. Add appointments from the agenda or Quick add.
- Open Calendar export from the agenda to open an individual item in Google Calendar or download selected items as an iCalendar file. On a computer, import that file in Google Calendar under Settings → Import & export.
- Open Google Calendar sync from Calendar & Agenda, connect your Google account, and choose the calendars to show. The agenda refreshes about once a minute while open and connected. Create and edit Google Calendar events directly from the agenda. Daybloom can move a local appointment to the selected Google calendar.
- Use Monthly Review to see routine consistency, spending, and goal progress. Monthly goal changes use progress updates recorded after the review feature was added.
- Use Routines to choose repeating weekdays and check off each occurrence separately.
- Select a goal to log progress or check off its next step. Select an entry’s title to edit or delete it.
- Drag a card’s lower right corner or open its options to resize it. Use Edit to reorder cards or change their visibility on each dashboard.
- Under Edit → Planner data, export a JSON backup or preview and restore a previous Daybloom export.

Entries, profile details, and dashboard settings live in browser local storage. The site does not require an account or send your entries to a server. Each browser profile and site origin has its own copy.

## Run locally

Run a static server from the repository root and open the local address.

```sh
python3 -m http.server 8080
```

## Verify changes

With Node.js 24 installed, run the regression suite from the repository root.

```sh
npm test
```

The Daybloom checks workflow runs the same suite on pushes and pull requests to `main`. The checks cover guided journal dates, agenda and routine scheduling, weekly reset, journal search and favorites, and backup compatibility.

## Deploy

Publish the root of the `main` branch in Settings → Pages. No build step is required.

## Connect Google Calendar

On the GitHub Pages site, open Calendar & Agenda → Google Calendar sync and choose Connect Google Calendar. Sign in with an approved test account, grant calendar-list and event access, then pick the calendars to show and where to save new appointments.

For a separate deployment or local development:

1. In a Google Cloud project, enable the Google Calendar API and configure the Google Auth Platform consent screen. For a personal test app, add the Google account you will connect as a test user.
2. Create a Web application OAuth client and add `https://etkhdaniel.github.io` as an authorized JavaScript origin. For local development, also register the local browser origin. The browser token flow uses the public client ID.
3. In Calendar & Agenda → Google Calendar sync → OAuth client setup, save your client ID before connecting.

Google events are read from Google Calendar and edits save there directly. The agenda checks for changes while it is visible and the Google session is active. Reconnect when Google expires the session.
