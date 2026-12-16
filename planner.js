export const pages = {
  week: { title: 'My Week', icon: 'calendar', cards: ['todos', 'water', 'homework', 'meals', 'fitness', 'journal', 'guided', 'routines'] },
  notes: { title: 'Notes', icon: 'notes', description: 'Your guided prompts, unguided thoughts, quick notes, and reading list.', cards: ['guided', 'journal', 'notes', 'reading'] },
  school: { title: 'School', icon: 'school', description: 'Keep assignments, classes, and study sessions in view.', cards: ['homework', 'classes', 'study'] },
  edit: { title: 'Edit', icon: 'edit', description: 'Choose where your cards go, how big they are, and which ones you see.' },
  goals: { title: 'Goals', icon: 'target', description: 'Break the big things into small steps you can track.', cards: ['goals', 'reading', 'fitness', 'finances'] },
  me: { title: 'Me', icon: 'user', description: 'Your profile and the routines that make up your day.', cards: ['profile', 'finances', 'pet', 'water', 'meals'] },
};

export const cards = {
  todos: { title: 'To-dos', icon: 'todo', color: 'lilac', add: 'Add a task', singular: 'task', empty: 'No tasks for this day.', fields: ['title', 'date', 'priority', 'body'], check: true },
  water: { title: 'Water tracker', icon: 'water', color: 'blue' },
  homework: { title: 'Homework', icon: 'school', color: 'peach', add: 'Add homework', singular: 'assignment', empty: 'No assignments to show.', fields: ['title', 'course', 'date'], check: true },
  meals: { title: 'Food log', icon: 'meal', color: 'mint', add: 'Log a meal', singular: 'meal', empty: 'No meals logged for this day.', fields: ['title', 'meal', 'date'] },
  fitness: { title: 'Fitness', icon: 'fitness', color: 'pink', add: 'Log a workout', singular: 'workout', empty: 'No workouts logged yet.', fields: ['title', 'minutes', 'date'] },
  guided: { title: 'Guided Journal', icon: 'book', color: 'mint' },
  journal: { title: 'Unguided Journal', icon: 'journal', color: 'lilac', add: 'Write a free entry', singular: 'unguided entry', empty: 'What’s on your mind?', fields: ['title', 'body', 'date'] },
  notes: { title: 'Quick notes', icon: 'notes', color: 'lilac', add: 'New note', singular: 'note', empty: 'Keep an idea here for later.', fields: ['title', 'body'] },
  reading: { title: 'Reading', icon: 'book', color: 'mint', add: 'Add a book', singular: 'book', empty: 'Your reading list is empty.', fields: ['title', 'author', 'progressPages', 'targetPages'] },
  classes: { title: 'My classes', icon: 'book', color: 'lilac', add: 'Add a class', singular: 'class', empty: 'Add your courses for the term.', fields: ['title', 'schedule', 'body'] },
  study: { title: 'Study sessions', icon: 'calendar', color: 'blue', add: 'Log study time', singular: 'study session', empty: 'No study sessions yet.', fields: ['title', 'minutes', 'date'] },
  goals: { title: 'My goals', icon: 'target', color: 'lilac', add: 'New goal', singular: 'goal', empty: 'Set a goal to start tracking it.', fields: ['title', 'target', 'progress', 'unit', 'nextStep', 'body'] },
  finances: { title: 'Finance tracker', icon: 'wallet', color: 'mint', add: 'Add a transaction', singular: 'transaction', empty: 'No income or expenses this month.', fields: ['title', 'direction', 'amount', 'date'] },
  pet: { title: 'Pet care', icon: 'paw', color: 'peach', add: 'Add a care task', singular: 'care task', empty: 'Add feeding, walks, or vet reminders.', fields: ['title', 'pet', 'date'], check: true },
  routines: { title: 'Routines', icon: 'repeat', color: 'mint', add: 'Add a routine', singular: 'routine', fields: ['title', 'routineCategory', 'date', 'endDate', 'weekdays'] },
  appointments: { title: 'Appointments', icon: 'calendar', color: 'pink', add: 'New appointment', singular: 'appointment', fields: ['title', 'date', 'time', 'body'] },
  inbox: { title: 'Quick Capture Inbox', icon: 'inbox', color: 'lilac', add: 'Capture a thought', singular: 'inbox item', fields: ['title', 'body'] },
  profile: { title: 'My profile', icon: 'user', color: 'lilac' },
};

export const storageKey = 'daybloom.planner.v1';
export const dateLabel = (date, options) => new Intl.DateTimeFormat('en-US', options).format(date);
export const dateKey = (date = new Date()) => [
  date.getFullYear(),
  String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0'),
].join('-');
export const fromKey = (key) => new Date(key + 'T12:00:00');
export function shift(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}
export function monday(date) {
  return shift(date, -((date.getDay() + 6) % 7));
}

const starterEntries = {
  todos: [
    { title: 'Plan the week', priority: 'Personal', done: true },
    { title: 'Pick up groceries', priority: 'Errands' },
    { title: 'Read 20 pages', priority: 'Personal' },
  ],
  homework: [
    { title: 'Chapter 4 problem set', course: 'Math', offset: 1 },
    { title: 'Essay outline', course: 'English', offset: 3 },
  ],
  meals: [{ title: 'Overnight oats & berries', meal: 'Breakfast' }],
  fitness: [{ title: 'Afternoon walk', minutes: 25 }],
  journal: [{ title: 'A little reset', body: 'What’s one small thing I can do today to make tomorrow easier?' }],
  notes: [{ title: 'Weekend ideas', body: 'Browse the bookshop, try a new recipe, and make a slow morning of it.' }],
  reading: [{ title: 'The Secret Garden', author: 'Frances Hodgson Burnett', progressPages: 48, targetPages: 240 }],
  classes: [{ title: 'English', schedule: 'Mon & Wed' }, { title: 'Math', schedule: 'Tue & Thu' }],
  study: [],
  goals: [
    { title: 'Read 12 books', target: 12, progress: 3, unit: 'books', nextStep: 'Pick my next book', body: 'Keep a book on my nightstand and make reading part of the evening.' },
    { title: 'Build a rainy-day fund', target: 500, progress: 120, unit: 'dollars', nextStep: 'Set aside $25 this week', body: 'Track small deposits toward a personal savings goal.' },
    { title: 'Move a little more', target: 20, progress: 6, unit: 'workouts', nextStep: 'Take a 20-minute walk', body: 'Make room for movement I actually enjoy.' },
  ],
  finances: [{ title: 'Coffee', amount: 4.5, direction: 'Expense' }, { title: 'Weekly allowance', amount: 40, direction: 'Income' }],
  pet: [{ title: 'Refill water bowl', pet: 'My pet' }],
  routines: [],
  appointments: [],
  inbox: [],
};

export function initialState() {
  const now = new Date();
  const today = dateKey(now);
  const items = Object.fromEntries(Object.entries(starterEntries).map(([key, entries]) => [
    key, entries.map(({ offset = 0, ...entry }, index) => ({
      ...entry, id: key + '-example-' + index, date: dateKey(shift(now, offset)), example: true,
    })),
  ]));
  return {
    profile: { name: '', avatar: '✿' },
    layouts: {},
    water: { [today]: 3 },
    waterGoal: 8,
    items,
    guidedResponses: {},
    weeklyResets: {},
    journalFavorites: { guided: {}, unguided: {} },
    hasExamples: true,
    waterExampleDay: today,
  };
}

export function hydrateState(saved) {
  const defaults = initialState();
  return { ...defaults, ...saved, items: { ...defaults.items, ...saved.items } };
}

export function layoutFor(state, page) {
  const defaults = pages[page].cards;
  const saved = state.layouts[page] ?? [];
  const valid = saved.filter(entry => defaults.includes(entry.key));
  return [...valid, ...defaults.filter(key => !valid.some(entry => entry.key === key))
    .map(key => ({ key, width: key === 'guided' && page === 'notes' ? 'wide' : 'regular', height: 0, hidden: false }))];
}
