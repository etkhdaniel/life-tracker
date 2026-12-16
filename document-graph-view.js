import { documentKinds } from './document-graph.js';
import { graphColors, mountForceGraph } from './force-graph.js';
import { icon } from './icons.js';
import { actionLink, escape } from './ui.js';

const batchSize = 24;
const labels = { notes: 'Quick notes', journal: 'Unguided journal', guided: 'Guided reflections' };

export function documentGraphView() {
  const legend = Object.entries(labels).map(([kind, label]) => kindLabel(kind, label)).join('');
  return '<section class="document-graph" aria-labelledby="graph-title">' +
    '<div class="tool-heading graph-heading"><div><a class="journal-back" href="#notes">' + icon('left', 15) + ' Notes</a>' +
    '<h1 id="graph-title">Document Graph</h1><p class="page-description">Explore how your notes and journal entries connect.</p></div>' +
    '<div class="graph-heading-actions"><button type="button" class="button outline" data-graph-command="refresh">' + icon('repeat', 16) + ' Refresh graph</button>' +
    '<p class="graph-notice" data-graph-notice role="status"></p></div></div>' +
    '<dl class="graph-stats" aria-label="Graph statistics" data-graph-stats></dl>' +
    '<div class="graph-workspace"><section class="graph-stage" aria-label="Graph visualization">' +
    '<div class="graph-stage-head"><div class="graph-modes" role="group" aria-label="Graph view">' +
    '<button type="button" data-graph-mode="2d" aria-pressed="true">2D</button>' +
    '<button type="button" data-graph-mode="3d" aria-pressed="false">3D</button></div>' +
    '<div class="graph-controls" role="group" aria-label="View controls">' +
    '<button type="button" data-graph-command="zoom-out" aria-label="Zoom out">' + icon('minus', 16) + '</button>' +
    '<button type="button" data-graph-command="zoom-in" aria-label="Zoom in">' + icon('plus', 16) + '</button>' +
    '<button type="button" data-graph-command="reset" aria-label="Reset graph view" title="Reset view">' + icon('target', 16) + '</button></div></div>' +
    '<div class="graph-canvas-wrap"><canvas class="graph-canvas" tabindex="0" aria-label="Interactive document graph" aria-describedby="graph-help"></canvas>' +
    '<p class="graph-empty" data-graph-empty hidden></p></div>' +
    '<div class="graph-stage-foot"><div class="graph-legend">' + legend + '</div>' +
    '<div class="graph-stage-status"><span data-graph-showing></span>' +
    '<button type="button" data-graph-command="more" data-graph-more>Load more nodes</button></div>' +
    '<p id="graph-help" class="graph-help"></p></div></section>' +
    '<aside class="graph-preview" aria-labelledby="graph-preview-title" data-graph-preview></aside></div>' +
    '<div class="graph-list-grid"><section class="graph-list-panel" aria-labelledby="graph-directory-title">' +
    '<div class="graph-list-heading"><h2 id="graph-directory-title">Documents</h2><label class="graph-search">' +
    icon('search', 15) + '<input type="search" maxlength="90" aria-label="Find a document" placeholder="Find a document"></label></div>' +
    '<ul class="graph-document-list" data-graph-list></ul><button type="button" class="button outline" data-graph-command="show-listed">Show more documents</button></section>' +
    '<section class="graph-list-panel" aria-labelledby="graph-top-title"><h2 id="graph-top-title">Most connected</h2>' +
    '<ul class="graph-document-list" data-graph-top></ul><div class="graph-link-hint"><strong>Link your writing</strong>' +
    '<p>Type <code>[[Document title]]</code> in a note or reflection, or copy a reference from any preview.</p></div></section></div></section>';
}

function kindLabel(kind, label = documentKinds[kind]) {
  return '<span class="graph-kind"><i style="--node-color:' + graphColors[kind] + '"></i>' + label + '</span>';
}

function nodeButton(doc, summary, selected) {
  return '<li><button type="button" class="graph-document-button" data-graph-node="' + escape(doc.id) +
    '" aria-pressed="' + (doc.id === selected) + '"><span><strong>' + escape(doc.title) + '</strong>' +
    '<small>' + escape(summary) + '</small></span>' + icon('right', 14) + '</button></li>';
}

function previewView(doc, index, visible, previewCount) {
  if (!doc) {
    return '<p class="graph-preview-label">Document preview</p><h2 id="graph-preview-title">Nothing selected</h2>' +
      '<p class="muted">Select a node or choose a document from the list.</p>';
  }
  const related = [...index.neighbors(doc.id)].map(id => index.records.get(id));
  const hidden = related.filter(other => !visible.has(other.id)).length;
  const body = doc.body.trim().replace(/\s+/g, ' ');
  return '<div class="graph-preview-meta">' + kindLabel(doc.kind) + '</div>' +
    '<h2 id="graph-preview-title">' + escape(doc.title) + '</h2>' +
    '<p class="graph-excerpt">' + escape(body ? body.slice(0, 280) + (body.length > 280 ? '…' : '') : 'This document has no text yet.') + '</p>' +
    '<div class="graph-preview-actions">' + actionLink(escape(doc.id), 'Open document', 'arrow', 'primary') +
    '<button type="button" class="button outline" data-graph-command="copy">Copy reference</button></div>' +
    '<div class="graph-preview-connections"><h3>Connections <span>' + related.length + '</span></h3>' +
    (related.length ? '<ul class="graph-document-list">' + related.slice(0, previewCount).map(other => {
      const linksTo = index.outgoing.get(doc.id)?.has(other.id);
      const linkedFrom = index.incoming.get(doc.id)?.has(other.id);
      const relation = linksTo && linkedFrom ? 'Linked both ways' : linksTo ? 'Links to' : 'Linked from';
      return nodeButton(other, relation + ' · ' + documentKinds[other.kind], doc.id);
    }).join('') + '</ul>' : '<p class="muted">No connections yet.</p>') +
    (related.length > previewCount ? '<button type="button" class="button outline" data-graph-command="show-related">Show more connections</button>' : '') +
    (hidden ? '<button type="button" class="button outline" data-graph-command="expand">Add connected nodes (' + hidden + ')</button>' : '') +
    '</div>';
}

export function mountDocumentGraph(root, index, viewState, readState) {
  const find = selector => root.querySelector(selector);
  const canvas = find('canvas');
  const scene = mountForceGraph(canvas, select);
  const search = find('input[type=search]');
  const buttons = command => find('[data-graph-command="' + command + '"]');
  let docs = [];
  let stats;
  let listingCount = batchSize;
  let previewCount = 8;
  const { visible } = viewState;

  function announce(message) {
    find('[data-graph-notice]').textContent = message;
  }

  function refresh(showStatus = false) {
    const { changed, removed } = index.refresh(readState());
    const ordered = index.ordered();
    const degrees = new Map(ordered.map(doc => [doc.id, index.neighbors(doc.id).size]));
    docs = ordered.sort((a, b) => degrees.get(b.id) - degrees.get(a.id));
    stats = index.statistics();
    for (const id of visible) {
      if (!index.records.has(id)) visible.delete(id);
    }
    if (!visible.size) for (const doc of docs.slice(0, batchSize)) visible.add(doc.id);
    if (!index.records.has(viewState.selected)) viewState.selected = docs[0]?.id;
    if (viewState.selected) visible.add(viewState.selected);
    find('[data-graph-stats]').innerHTML = [
      ['Documents', stats.documents],
      ['Connections', stats.connections],
      ['Orphans', stats.orphans],
    ].map(([label, count]) => '<div><dt>' + label + '</dt><dd>' + count + '</dd></div>').join('');
    find('[data-graph-top]').innerHTML = stats.mostConnected.length
      ? stats.mostConnected.map(({ doc, count }) => nodeButton(doc, count + (count === 1 ? ' connection' : ' connections'), viewState.selected)).join('')
      : '<li class="muted">Linked documents will appear here.</li>';
    update();
    if (showStatus) announce(changed || removed
      ? 'Graph updated. ' + changed + ' added or changed, ' + removed + ' removed.'
      : 'Graph is up to date.');
  }

  function updateList() {
    const query = search.value.trim().toLowerCase();
    const matches = query ? docs.filter(doc => doc.title.toLowerCase().includes(query)) : docs;
    find('[data-graph-list]').innerHTML = matches.length
      ? matches.slice(0, listingCount).map(doc => nodeButton(doc, documentKinds[doc.kind], viewState.selected)).join('')
      : '<li class="muted">' + (query ? 'No matching documents.' : 'No saved documents yet.') + '</li>';
    buttons('show-listed').hidden = matches.length <= listingCount;
  }

  function update() {
    find('[data-graph-preview]').innerHTML =
      previewView(index.records.get(viewState.selected), index, visible, previewCount);
    for (const control of root.querySelectorAll('[data-graph-top] button')) {
      control.setAttribute('aria-pressed', control.dataset.graphNode === viewState.selected);
    }
    updateList();
    const empty = find('[data-graph-empty]');
    empty.hidden = Boolean(visible.size && scene);
    empty.textContent = !scene ? 'The canvas is unavailable. Explore your documents in the list below.'
      : 'Save a quick note or journal entry to start your graph.';
    scene?.setGraph([...visible].map(id => index.records.get(id)), index, viewState.selected);
    const more = stats.documents - visible.size;
    find('[data-graph-more]').hidden = more <= 0;
    find('[data-graph-showing]').textContent = 'Showing ' + visible.size + ' of ' + stats.documents;
    for (const control of root.querySelectorAll('[data-graph-mode]')) {
      control.setAttribute('aria-pressed', control.dataset.graphMode === viewState.mode);
      control.disabled = !scene;
    }
    find('#graph-help').textContent = viewState.mode === '3d'
      ? 'Drag or use arrow keys to orbit. Shift-drag to pan.'
      : 'Drag a node to move it, or drag the background to pan.';
  }

  function select(id) {
    if (!index.records.has(id)) return;
    viewState.selected = id;
    visible.add(id);
    previewCount = 8;
    update();
    announce(index.records.get(id).title + ' selected.');
  }

  function showBatch(choices) {
    let added = 0;
    for (const id of choices) {
      if (visible.has(id)) continue;
      visible.add(id);
      if (++added === batchSize) break;
    }
    update();
    announce(added + (added === 1 ? ' document added to the graph.' : ' documents added to the graph.'));
  }

  async function copyReference(control) {
    const id = viewState.selected;
    const reference = '[[' + id + ']]';
    try {
      await navigator.clipboard.writeText(reference);
      announce('Reference copied. Paste it into a note or journal entry.');
    } catch {
      const fallback = document.createElement('input');
      fallback.readOnly = true;
      fallback.value = reference;
      fallback.setAttribute('aria-label', 'Document reference to copy');
      control.replaceWith(fallback);
      fallback.select();
      announce('Copy the selected document reference.');
    }
  }

  root.addEventListener('click', event => {
    const control = event.target.closest('button');
    if (!control) return;
    if (control.dataset.graphNode) {
      const origin = control.closest('section, aside');
      select(control.dataset.graphNode);
      const replacement = [...origin.querySelectorAll('[data-graph-node]')]
        .find(item => item.dataset.graphNode === control.dataset.graphNode);
      (replacement ?? find('[data-graph-preview] a'))?.focus({ preventScroll: true });
    } else if (control.dataset.graphMode) {
      viewState.mode = control.dataset.graphMode;
      scene?.setMode(viewState.mode);
      update();
    } else {
      switch (control.dataset.graphCommand) {
        case 'refresh': refresh(true); break;
        case 'expand':
          showBatch(index.neighbors(viewState.selected));
          (buttons('expand') ?? find('[data-graph-preview] a'))?.focus({ preventScroll: true });
          break;
        case 'show-related':
          previewCount += batchSize;
          update();
          (buttons('show-related') ?? find('[data-graph-preview] a'))?.focus({ preventScroll: true });
          break;
        case 'more':
          showBatch(docs.map(doc => doc.id));
          if (control.hidden) canvas.focus({ preventScroll: true });
          break;
        case 'show-listed':
          listingCount += batchSize;
          updateList();
          if (control.hidden) search.focus({ preventScroll: true });
          break;
        case 'copy': void copyReference(control); break;
        case 'zoom-in': scene?.adjustZoom(1.2); break;
        case 'zoom-out': scene?.adjustZoom(1 / 1.2); break;
        case 'reset': scene?.resetView(); break;
      }
    }
  });
  search.addEventListener('input', () => {
    listingCount = batchSize;
    updateList();
  });
  scene?.setMode(viewState.mode);
  refresh();
  return { refresh, destroy: () => scene?.destroy() };
}
