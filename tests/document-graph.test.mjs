import assert from 'node:assert/strict';
import test from 'node:test';
import { createDocumentIndex, documentHref, parseDocumentRoute } from '../document-graph.js';
import { projectPoint } from '../force-graph.js';

const note = (id, title, body = '') => ({ id, title, body });
const noteId = id => documentHref('notes', id);

test('the graph counts unique connections, ignores self-links, and includes saved guided days', () => {
  const reference = documentHref('guided', '2027-01-01');
  const state = {
    items: {
      notes: [note('a', 'Summer plans', '[[ book   list ]] [[' + reference + ']] [[Summer plans]] [[Missing]]'), note('c', 'Orphan')],
      journal: [note('b', 'Book List', '[[Summer plans]]')],
    },
    guidedResponses: { '2027-01-01': { 1: 'A saved reflection' }, '2027-01-02': {} },
  };
  const index = createDocumentIndex();
  assert.deepEqual(index.refresh(state), { changed: 4, removed: 0 });
  assert.deepEqual(index.refresh(state), { changed: 0, removed: 0 });
  assert.deepEqual(index.neighbors(noteId('a')), new Set([documentHref('journal', 'b'), reference]));
  assert.deepEqual(index.incoming.get(noteId('a')), new Set([documentHref('journal', 'b')]));
  const { documents, connections, orphans, mostConnected } = index.statistics();
  assert.deepEqual([documents, connections, orphans, mostConnected[0].count], [4, 2, 1, 2]);
});

test('incremental refresh resolves newly added titles, drops ambiguous links, and keeps stable references through renames', () => {
  const source = note('source', 'Source', '[[Shared]] [[' + noteId('stable') + ']]');
  const stable = note('stable', 'Original title');
  const state = { items: { notes: [source, stable], journal: [] }, guidedResponses: {} };
  const index = createDocumentIndex();
  index.refresh(state);
  const previous = index.records.get(noteId('source'));
  state.items.notes.push(note('one', 'Shared'));
  assert.deepEqual(index.refresh(state), { changed: 1, removed: 0 });
  assert.equal(index.records.get(noteId('source')), previous);
  assert.deepEqual(index.neighbors(noteId('source')), new Set([noteId('one'), noteId('stable')]));
  state.items.notes.push(note('two', 'shared'));
  stable.title = 'Renamed';
  index.refresh(state);
  assert.deepEqual(index.neighbors(noteId('source')), new Set([noteId('stable')]));
  state.items.notes = state.items.notes.filter(doc => doc.id !== 'two' && doc.id !== 'stable');
  assert.deepEqual(index.refresh(state), { changed: 0, removed: 2 });
  assert.deepEqual(index.neighbors(noteId('source')), new Set([noteId('one')]));
  assert.equal(index.incoming.has(noteId('stable')), false);
});

test('document routes preserve encoded IDs and 3D projection changes as the camera orbits', () => {
  const id = 'note/with #characters';
  assert.deepEqual(parseDocumentRoute(documentHref('journal', id).slice(1)), { kind: 'journal', id });
  assert.equal(parseDocumentRoute('notes/document/notes/%xx'), null);
  assert.equal(parseDocumentRoute('notes/document/goals/example'), null);
  const point = { x: 10, y: 20, z: 80 };
  assert.deepEqual(projectPoint(point), { x: 10, y: 20, depth: 0, scale: 1 });
  const front = projectPoint(point, { yaw: 0, pitch: 0 }, true);
  const side = projectPoint(point, { yaw: Math.PI / 2, pitch: 0 }, true);
  assert.ok(front.scale > side.scale);
  assert.ok(side.x > front.x);
});
