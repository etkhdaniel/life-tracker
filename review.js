import { agendaDates, routineDone, routineOccurs } from './planning.js';

export function recordGoalProgress(goal, next, date) {
  if (next === goal.progress) return;
  goal.progressHistory ??= {};
  const previous = goal.progressHistory[date]?.previous ?? goal.progress;
  goal.progressHistory[date] = { previous, current: next };
  goal.progress = next;
}

export function monthlyReview(state, date, through) {
  const dates = agendaDates(date, 'month').filter(day => day <= through);
  const month = date.slice(0, 7);
  const routines = state.items.routines.map(item => {
    const completed = dates.filter(day => routineDone(item, day)).length;
    const scheduled = dates.filter(day => routineOccurs(item, day) || routineDone(item, day)).length;
    return { title: item.title, completed, scheduled };
  }).filter(item => item.scheduled);
  const routineTotals = routines.reduce((totals, item) => ({
    completed: totals.completed + item.completed,
    scheduled: totals.scheduled + item.scheduled,
  }), { completed: 0, scheduled: 0 });

  let income = 0;
  let expenses = 0;
  let transactionCount = 0;
  for (const transaction of state.items.finances) {
    if (!transaction.date.startsWith(month) || transaction.date > through) continue;
    const cents = Math.round(transaction.amount * 100);
    if (transaction.direction === 'Income') income += cents;
    else expenses += cents;
    transactionCount++;
  }

  const goals = state.items.goals.filter(goal => goal.date.slice(0, 7) <= month).map(goal => {
    const history = Object.entries(goal.progressHistory ?? {})
      .filter(([key]) => key <= through).sort(([a], [b]) => a.localeCompare(b));
    const monthHistory = history.filter(([key]) => key.startsWith(month));
    return {
      title: goal.title, current: goal.progress, target: goal.target, unit: goal.unit,
      updates: monthHistory.length,
      change: Math.round(monthHistory.reduce((sum, [, item]) => sum + item.current - item.previous, 0) * 100) / 100,
    };
  });
  return {
    dates,
    routines,
    routineTotals,
    goals,
    money: { income: income / 100, expenses: expenses / 100, net: (income - expenses) / 100, transactionCount },
  };
}
