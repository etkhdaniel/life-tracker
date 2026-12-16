import { guidedHref } from './journal.js';

export const graphHref = '#notes/graph';
export const documentKinds = {
  notes: 'Quick note',
  journal: 'Unguided journal',
  guided: 'Guided journal',
};

export const documentHref = (kind, id) => kind === 'guided'
  ? guidedHref(id)
  : '#notes/document/' + kind + '/' + encodeURIComponent(id);

export function parseDocumentRoute(route) {
  const match = /^notes\/document\/(notes|journal)\/([^/]+)$/.exec(route);
  if (!match) return null;
  try {
    return { kind: match[1], id: decodeURIComponent(match[2]) };
  } catch {
    return null;
  }
}

function referenceKey(value) {
  const text = value.trim();
  return /^#notes\/(?:document|guided)\//.test(text)
    ? text
    : text.normalize('NFC').replace(/\s+/g, ' ').toLowerCase();
}

function references(body) {
  return new Set([...body.matchAll(/\[\[([^\[\]\r\n]+)\]\]/g)]
    .map(match => referenceKey(match[1])).filter(Boolean));
}

function* documents(state) {
  for (const kind of ['notes', 'journal']) {
    for (const item of state.items[kind]) {
      const id = documentHref(kind, item.id);
      yield { id, kind, title: item.title, date: item.date, body: item.body || '' };
    }
  }
  for (const [date, replies] of Object.entries(state.guidedResponses)) {
    const id = documentHref('guided', date);
    const body = Object.values(replies).join('\n\n');
    if (body.trim()) yield { id, kind: 'guided', title: 'Guided Journal · ' + date, date, body };
  }
}

function addTo(index, key, value) {
  if (!index.has(key)) index.set(key, new Set());
  index.get(key).add(value);
}

function removeFrom(index, key, value) {
  const values = index.get(key);
  if (!values) return;
  values.delete(value);
  if (!values.size) index.delete(key);
}

export function createDocumentIndex() {
  const records = new Map();
  const byTitle = new Map();
  const referencedBy = new Map();
  const outgoing = new Map();
  const incoming = new Map();

  function refresh(state) {
    const seen = new Set();
    const affected = new Set();
    const changedKeys = new Set();
    let changed = 0;
    let removed = 0;

    for (const record of documents(state)) {
      const { id, title, date, body } = record;
      const previous = records.get(id);
      seen.add(id);
      if (previous?.title === title && previous?.date === date && previous?.body === body) continue;
      if (previous?.title !== title) {
        if (previous) {
          const oldTitle = referenceKey(previous.title);
          removeFrom(byTitle, oldTitle, id);
          changedKeys.add(oldTitle);
        }
        const titleKey = referenceKey(title);
        addTo(byTitle, titleKey, id);
        changedKeys.add(titleKey);
      }
      if (!previous) changedKeys.add(id);
      const links = previous?.body === body ? previous.links : references(body);
      if (links !== previous?.links) {
        for (const key of previous?.links ?? []) removeFrom(referencedBy, key, id);
        for (const key of links) addTo(referencedBy, key, id);
        affected.add(id);
      }
      records.set(id, { ...record, links });
      changed++;
    }

    for (const [id, record] of records) {
      if (seen.has(id)) continue;
      const titleKey = referenceKey(record.title);
      removeFrom(byTitle, titleKey, id);
      for (const key of record.links) removeFrom(referencedBy, key, id);
      for (const target of outgoing.get(id) ?? []) removeFrom(incoming, target, id);
      outgoing.delete(id);
      records.delete(id);
      changedKeys.add(id);
      changedKeys.add(titleKey);
      removed++;
    }

    for (const key of changedKeys) {
      for (const source of referencedBy.get(key) ?? []) affected.add(source);
    }
    for (const source of affected) {
      for (const target of outgoing.get(source) ?? []) removeFrom(incoming, target, source);
      outgoing.delete(source);
      for (const key of records.get(source).links) {
        const names = byTitle.get(key);
        const target = records.has(key) ? key : names?.size === 1 ? names.values().next().value : null;
        if (!target || target === source) continue;
        addTo(outgoing, source, target);
        addTo(incoming, target, source);
      }
    }
    return { changed, removed };
  }

  const neighbors = id => new Set([...(outgoing.get(id) ?? []), ...(incoming.get(id) ?? [])]);
  const ordered = () => [...records.values()].sort((a, b) =>
    (b.date || '').localeCompare(a.date || '') || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));

  function statistics() {
    const connected = ordered().map(doc => ({ doc, count: neighbors(doc.id).size }));
    const degree = connected.reduce((sum, { count }) => sum + count, 0);
    return {
      documents: records.size,
      connections: degree / 2,
      orphans: connected.filter(({ count }) => !count).length,
      mostConnected: connected.filter(({ count }) => count).sort((a, b) => b.count - a.count).slice(0, 5),
    };
  }

  return { refresh, records, ordered, neighbors, outgoing, incoming, statistics };
}
