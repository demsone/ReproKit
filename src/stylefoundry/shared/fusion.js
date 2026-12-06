// Style fusion: weights, and which style controls which design dimension. Deterministic and DOM-free.
import { styleByName } from './glossary/index.js';

export const MAX_STYLES = 3;

export const DIMENSIONS = [
  ['composition', 'Composition'], ['hierarchy', 'Hierarchy'], ['typography', 'Typography'], ['colour', 'Colour'],
  ['geometry', 'Geometry'], ['spacing', 'Spacing'], ['imagery', 'Imagery'], ['materials', 'Materials'],
  ['components', 'Components'], ['interaction', 'Interaction'], ['motion', 'Motion'], ['mood', 'Mood'],
].map(([key, label]) => ({ key, label }));

// Whole-number shares that always total 100 (largest remainder). All-zero input becomes an even split.
export function normaliseWeights(raw) {
  if (!raw.length) return [];
  const clean = raw.map(w => (Number.isFinite(+w) && +w > 0 ? +w : 0));
  const total = clean.reduce((a, b) => a + b, 0);
  const exact = total === 0 ? clean.map(() => 100 / clean.length) : clean.map(w => (w / total) * 100);
  const floors = exact.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => [v - floors[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) floors[order[k][1]]++;
  return floors;
}

export const rawTotal = selection => selection.reduce((a, s) => a + (+s.weight || 0), 0);

// True when the slider values are not what will be used, so the UI must say so.
export const weightsWereScaled = selection => selection.length > 0 && rawTotal(selection) !== 100;

function affinity(style, dim) {
  if (style.leads.includes(dim)) return 3;
  if (style.supports.includes(dim)) return 1.6;
  return 0.6;
}

// Gives each dimension one owner. A style's number of dimensions follows its share, and every
// style controls at least one. Overrides from the user always win.
export function assignRoles(selection, overrides = {}) {
  const styles = selection.map(s => styleByName(s.name)).filter(Boolean);
  if (!styles.length) return {};
  const shares = normaliseWeights(selection.map(s => s.weight));
  const roles = {};
  const counts = new Map(styles.map(s => [s.name, 0]));
  for (const [dim, name] of Object.entries(overrides || {})) {
    if (counts.has(name) && DIMENSIONS.some(d => d.key === dim)) { roles[dim] = name; counts.set(name, counts.get(name) + 1); }
  }
  const targets = new Map(styles.map((s, i) => [s.name, Math.max(1, Math.round((shares[i] / 100) * DIMENSIONS.length))]));
  const pairs = [];
  DIMENSIONS.forEach(({ key }, dimIndex) => {
    if (roles[key]) return;
    styles.forEach((s, i) => pairs.push({ key, name: s.name, score: shares[i] * affinity(s, key), fit: affinity(s, key), i, dimIndex }));
  });
  pairs.sort((a, b) => (b.fit - a.fit) || (b.score - a.score) || a.i - b.i || a.dimIndex - b.dimIndex);
  for (const p of pairs) {
    if (roles[p.key] || counts.get(p.name) >= targets.get(p.name)) continue;
    roles[p.key] = p.name; counts.set(p.name, counts.get(p.name) + 1);
  }
  // Anything left goes to the style with the strongest claim, whatever its target.
  const remainder = [...pairs].sort((a, b) => b.score - a.score);
  for (const p of remainder) {
    if (!roles[p.key]) { roles[p.key] = p.name; counts.set(p.name, counts.get(p.name) + 1); }
  }
  return roles;
}

export const dimensionsFor = (name, roles) => DIMENSIONS.filter(d => roles[d.key] === name).map(d => d.label);

// The full picture of a selection: canonical styles, visible shares and assigned roles.
export function resolveFusion(selection, overrides = {}) {
  const valid = selection.filter(s => styleByName(s.name)).slice(0, MAX_STYLES);
  const shares = normaliseWeights(valid.map(s => s.weight));
  const roles = assignRoles(valid, overrides);
  const members = valid.map((s, i) => ({
    name: s.name, share: shares[i], note: (s.note || '').trim(), style: styleByName(s.name), controls: dimensionsFor(s.name, roles),
  }));
  return { members, roles };
}

export function fusionTitle(members) {
  return members.map(m => `${m.name} ${m.share}%`).join(' + ');
}
