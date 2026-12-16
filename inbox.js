export const inboxDestinations = { todos: 'Task', appointments: 'Appointment', notes: 'Note' };

export function convertCapture(items, sourceId, destination, entry) {
  if (!Object.hasOwn(inboxDestinations, destination) || !items.inbox.some(item => item.id === sourceId)) {
    return null;
  }
  return {
    ...items,
    inbox: items.inbox.filter(item => item.id !== sourceId),
    [destination]: [entry, ...items[destination]],
  };
}
