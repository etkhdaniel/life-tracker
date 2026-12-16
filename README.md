# Daybloom

Daybloom is a personal planner with six pages: My Week, Notes, School, Edit, Goals, and Me. It uses plain HTML, CSS, and JavaScript.

- Select a day to see its tasks, water, and meal log. The week view also shows homework, workouts, and journal entries.
- Use the toolbar or Quick Capture Inbox to save a thought. Open the inbox to move it into To-dos, Calendar & Agenda, or Quick notes.
- Open Guided Journal from Notes or My Week. It maps the 365 numbered days of Chanelle Garrow’s *365 Days of Self Discovery* to January 1 through December 31, 2027. Use the date picker to jump to a prompt or revisit your answers.
- Use Unguided Journal to write freely at any time. Existing journal entries remain there.
- Open Search & Favorites in Notes to find guided prompts and entries from either journal. Use a star to bookmark a prompt or entry.
- Open Weekly Reset from My Week to review unfinished to-dos, move them to next Monday, see next week’s deadlines, and save three priorities.
- Use Calendar & Agenda for daily, weekly, and monthly views of homework, appointments, to-dos, pet care, and routines. Add appointments from the agenda or Quick add.
- Open Calendar export from the agenda to open an individual item in Google Calendar or download selected items as an iCalendar file. On a computer, import that file in Google Calendar under Settings → Import & export.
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
