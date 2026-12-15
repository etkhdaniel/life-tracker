# Daybloom

Daybloom is a personal planner with six pages: My Week, Notes, School, Edit, Goals, and Me. It uses plain HTML, CSS, and JavaScript.

- Select a day to see its tasks, water, and meal log. The week view also shows homework, workouts, and journal entries.
- Capture a quick note in the toolbar or use Quick add for the other entry types.
- Open Guided Journal from Notes or My Week. It maps the 365 numbered days of Chanelle Garrow’s *365 Days of Self Discovery* to January 1 through December 31, 2027. Use the date picker to jump to a prompt or revisit your answers.
- Use Unguided Journal to write freely at any time. Existing journal entries remain there.
- Select a goal to log progress or check off its next step. Select an entry’s title to edit or delete it.
- Drag a card’s lower right corner or open its options to resize it. Use Edit to reorder cards or change their visibility on each dashboard.
- Remove starter entries in Edit and use Export data to save a JSON copy.

Entries, profile details, and dashboard settings live in browser local storage. The site does not require an account or send your entries to a server. Each browser profile and site origin has its own copy.

## Run locally

Run a static server from the repository root and open the local address.

```sh
python3 -m http.server 8080
```

## Deploy

Publish the root of the `main` branch in Settings → Pages. No build step is required.
