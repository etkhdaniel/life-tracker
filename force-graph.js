import { clamp } from './ui.js';

export const graphColors = { notes: '#ddd0a0', journal: '#d0bce6', guided: '#adcca6' };
const goldenAngle = Math.PI * (3 - Math.sqrt(5));

export function projectPoint(point, orbit = { yaw: 0, pitch: 0 }, is3D = false) {
  if (!is3D) return { x: point.x, y: point.y, depth: 0, scale: 1 };
  const cosine = Math.cos(orbit.yaw);
  const sine = Math.sin(orbit.yaw);
  const x = point.x * cosine + point.z * sine;
  const z = point.z * cosine - point.x * sine;
  const tiltCosine = Math.cos(orbit.pitch);
  const tiltSine = Math.sin(orbit.pitch);
  const y = point.y * tiltCosine - z * tiltSine;
  const depth = point.y * tiltSine + z * tiltCosine;
  const scale = 680 / Math.max(280, 680 - depth);
  return { x: x * scale, y: y * scale, depth, scale };
}

export function mountForceGraph(canvas, onSelect) {
  const context = canvas.getContext('2d');
  if (!context) return null;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const events = new AbortController();
  const options = { signal: events.signal };
  const points = new Map();
  const orbit = { yaw: -.45, pitch: .33 };
  let dimension = '2d';
  let selected;
  let hovered;
  let edges = [];
  let paintNodes = [];
  let gesture;
  let width = 0;
  let height = 0;
  let panX = 0;
  let panY = 0;
  let zoom = 1;
  let fitScale = 1;
  let energy = 0;
  let frame;
  let sequence = 0;
  let strideOffset = 0;

  function scaleForView() {
    return fitScale * zoom;
  }

  function plot(point, position) {
    const scale = scaleForView();
    return {
      x: width / 2 + panX + position.x * scale,
      y: height / 2 + panY + position.y * scale,
      depth: position.depth,
      radius: clamp((5 + Math.min(7, Math.sqrt(point.count) * 2.2)) *
        Math.sqrt(zoom) * position.scale, 4, 23),
    };
  }

  function push(a, b, strength) {
    const x = b.x - a.x || .01;
    const y = b.y - a.y;
    const z = dimension === '3d' ? b.z - a.z : 0;
    const distance = Math.hypot(x, y, z);
    const force = strength(distance);
    a.vx += x * force;
    a.vy += y * force;
    a.vz += z * force;
    b.vx -= x * force;
    b.vy -= y * force;
    b.vz -= z * force;
  }

  function tick() {
    const nodes = [...points.values()];
    const stride = Math.max(1, Math.ceil(nodes.length / 140));
    strideOffset = (strideOffset + 1) % stride;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1 + strideOffset; j < nodes.length; j += stride) {
        push(nodes[i], nodes[j], distance => -energy * 115 / (distance ** 2 + 24));
      }
    }
    for (const edge of edges) {
      push(edge.a, edge.b, distance => energy * .025 * (distance - 104) / distance);
    }
    for (const node of nodes) {
      if (gesture?.node === node && gesture.moved) {
        node.vx = node.vy = node.vz = 0;
        continue;
      }
      for (const axis of dimension === '3d' ? 'xyz' : 'xy') {
        const velocity = 'v' + axis;
        node[velocity] = (node[velocity] - node[axis] * .006 * energy) * .78;
        node[axis] = clamp(node[axis] + clamp(node[velocity], -24, 24), -420, 420);
      }
    }
    energy *= .956;
  }

  function paint() {
    context.clearRect(0, 0, width, height);
    const positions = [...points.values()].map(node => [node, projectPoint(node, orbit, dimension === '3d')]);
    if (!gesture?.moved && zoom === 1 && !panX && !panY) {
      let extentX = 1;
      let extentY = 1;
      for (const [, position] of positions) {
        extentX = Math.max(extentX, Math.abs(position.x));
        extentY = Math.max(extentY, Math.abs(position.y));
      }
      fitScale = Math.max(.05, Math.min(width / 620, height / 420,
        (width / 2 - 35) / extentX, (height / 2 - 34) / extentY));
    }
    const projected = new Map(positions.map(([node, position]) => [node.id, { ...plot(node, position), node }]));
    const related = new Set();
    const ordinary = [];
    const highlighted = [];
    for (const edge of edges) {
      const a = projected.get(edge.a.id);
      const b = projected.get(edge.b.id);
      if (edge.a.id === selected || edge.b.id === selected) {
        related.add(edge.a.id);
        related.add(edge.b.id);
        highlighted.push([a, b]);
      } else ordinary.push([a, b]);
    }
    for (const [segments, color, lineWidth] of [
      [ordinary, selected ? '#c7c8b53a' : '#c7c8b572', 1],
      [highlighted, '#d9e0b6b8', 1.6],
    ]) {
      context.strokeStyle = color;
      context.lineWidth = lineWidth;
      context.beginPath();
      for (const [a, b] of segments) {
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
      }
      context.stroke();
    }
    paintNodes = [...projected.values()].sort((a, b) => a.depth - b.depth);
    const labels = [];
    for (const item of paintNodes) {
      const { node, x, y, radius } = item;
      const active = node.id === selected || node.id === hovered;
      context.globalAlpha = !selected || active || related.has(node.id) ? 1 : .52;
      context.beginPath();
      context.arc(x, y, radius, 0, 2 * Math.PI);
      context.fillStyle = graphColors[node.kind];
      context.fill();
      if (active) {
        context.beginPath();
        context.arc(x, y, radius + 4, 0, 2 * Math.PI);
        context.strokeStyle = '#f6edcf';
        context.lineWidth = 1.5;
        context.stroke();
      }
      if (active || paintNodes.length <= 14 || related.has(node.id) && paintNodes.length < 38) {
        labels.push({ ...item, active });
      }
    }
    context.globalAlpha = 1;
    context.textAlign = 'center';
    context.textBaseline = 'top';
    context.font = '600 12px "Daybloom Sans", sans-serif';
    context.lineWidth = 4;
    context.strokeStyle = '#232921';
    for (const { node, x, y, radius, active } of labels.sort((a, b) => a.active - b.active)) {
      const title = node.title.length > 25 ? node.title.slice(0, 24) + '…' : node.title;
      const textX = clamp(x, 68, Math.max(68, width - 68));
      context.strokeText(title, textX, y + radius + 7, 132);
      context.fillStyle = active ? '#fff9e6' : '#dedbcc';
      context.fillText(title, textX, y + radius + 7, 132);
    }
  }

  function draw() {
    frame = undefined;
    if (energy > .035) tick();
    paint();
    if (energy > .035) schedule();
  }

  function schedule() {
    frame ??= requestAnimationFrame(draw);
  }

  function warm(amount) {
    energy = Math.max(energy, amount);
    if (reducedMotion) {
      while (energy > .035) tick();
    }
    schedule();
  }

  function setGraph(documents, index, selection) {
    const ids = new Set(documents.map(doc => doc.id));
    let changed = false;
    for (const id of points.keys()) {
      if (!ids.has(id)) changed = points.delete(id) || changed;
    }
    for (const doc of documents) {
      const count = index.neighbors(doc.id).size;
      if (points.has(doc.id)) {
        Object.assign(points.get(doc.id), { title: doc.title, kind: doc.kind, count });
        continue;
      }
      const anchorId = [...index.neighbors(doc.id)].find(id => points.has(id));
      const anchor = points.get(anchorId);
      const angle = sequence * goldenAngle;
      const radius = anchor ? 66 : Math.min(185, Math.sqrt(sequence) * 37);
      points.set(doc.id, {
        id: doc.id, title: doc.title, kind: doc.kind, count,
        x: (anchor?.x ?? 0) + Math.cos(angle) * radius,
        y: (anchor?.y ?? 0) + Math.sin(angle) * radius,
        z: (anchor?.z ?? 0) + Math.sin(angle * .72) * 83,
        vx: 0, vy: 0, vz: 0,
      });
      sequence++;
      changed = true;
    }
    const nextEdges = [];
    for (const [id, a] of points) {
      for (const other of index.neighbors(id)) {
        if (id < other && points.has(other)) nextEdges.push({ a, b: points.get(other) });
      }
    }
    const oldPairs = new Set(edges.map(({ a, b }) => a.id + '\n' + b.id));
    changed ||= edges.length !== nextEdges.length ||
      nextEdges.some(({ a, b }) => !oldPairs.has(a.id + '\n' + b.id));
    edges = nextEdges;
    selected = selection;
    if (changed) warm(.95);
    schedule();
  }

  function resetView() {
    zoom = 1;
    panX = panY = 0;
    orbit.yaw = -.45;
    orbit.pitch = .33;
    schedule();
  }

  function adjustZoom(factor) {
    zoom = clamp(zoom * factor, .38, 4);
    schedule();
  }

  function rotate(dx, dy) {
    orbit.yaw += dx;
    orbit.pitch = clamp(orbit.pitch + dy, -Math.PI / 2, Math.PI / 2);
    schedule();
  }

  function setMode(mode) {
    if (dimension === mode) return;
    dimension = mode;
    resetView();
    warm(.7);
  }

  function hitTest(x, y) {
    return paintNodes.findLast(point => Math.hypot(x - point.x, y - point.y) <= Math.max(point.radius + 7, 13))?.node;
  }

  canvas.addEventListener('pointerdown', event => {
    if (gesture || event.button !== 0) return;
    const node = hitTest(event.offsetX, event.offsetY);
    gesture = { id: event.pointerId, node: dimension === '2d' && !event.shiftKey ? node : null,
      target: node, mode: dimension === '3d' && !event.shiftKey ? 'orbit' : 'pan',
      x: event.clientX, y: event.clientY, moved: false };
    canvas.setPointerCapture(event.pointerId);
  }, options);

  canvas.addEventListener('pointermove', event => {
    if (!gesture) {
      hovered = hitTest(event.offsetX, event.offsetY)?.id;
      canvas.style.cursor = hovered ? 'pointer' : 'grab';
      schedule();
      return;
    }
    if (event.pointerId !== gesture.id) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 4) return;
    Object.assign(gesture, { x: event.clientX, y: event.clientY, moved: true });
    canvas.style.cursor = 'grabbing';
    if (gesture.node) {
      const viewScale = scaleForView() || 1;
      gesture.node.x += dx / viewScale;
      gesture.node.y += dy / viewScale;
      warm(.55);
    } else if (gesture.mode === 'orbit') {
      rotate(dx * .009, dy * .009);
    } else {
      panX += dx;
      panY += dy;
    }
    schedule();
  }, options);

  function endGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    const { target, moved } = gesture;
    gesture = undefined;
    canvas.style.cursor = 'grab';
    if (event.type === 'pointerup' && !moved && target) onSelect(target.id);
  }
  canvas.addEventListener('pointerup', endGesture, options);
  canvas.addEventListener('pointercancel', endGesture, options);
  canvas.addEventListener('lostpointercapture', endGesture, options);
  canvas.addEventListener('pointerleave', () => {
    hovered = undefined;
    schedule();
  }, options);

  canvas.addEventListener('wheel', event => {
    if (document.activeElement !== canvas) return;
    event.preventDefault();
    adjustZoom(Math.exp(clamp(-event.deltaY * .0015, -.5, .5)));
  }, { ...options, passive: false });

  canvas.addEventListener('keydown', event => {
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const movement = directions[event.key];
    if (movement) {
      if (dimension === '3d' && !event.shiftKey) rotate(movement[0] * .14, movement[1] * .14);
      else {
        panX += movement[0] * 25;
        panY += movement[1] * 25;
        schedule();
      }
    } else if (event.key === '+' || event.key === '=') adjustZoom(1.18);
    else if (event.key === '-') adjustZoom(1 / 1.18);
    else if (event.key === 'Home') resetView();
    else return;
    event.preventDefault();
  }, options);

  const resize = new ResizeObserver(([entry]) => {
    ({ width, height } = entry.contentRect);
    fitScale = Math.min(width / 620, height / 420);
    const density = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    context.setTransform(density, 0, 0, density, 0, 0);
    schedule();
  });
  resize.observe(canvas);

  function destroy() {
    events.abort();
    resize.disconnect();
    cancelAnimationFrame(frame);
  }

  return { setGraph, setMode, adjustZoom, resetView, destroy };
}
