// Surprise me: three distinct directions from the glossary alone, or validation of a model's answer.
import { STYLES, styleByName } from './glossary/index.js';
import { normaliseWeights, resolveFusion, MAX_STYLES } from './fusion.js';

const SLOTS = [
  { temper: 'structured', name: 'Structured and graphic', count: 2, character: 'Built on a visible system. Structure and clarity carry the idea.' },
  { temper: 'atmospheric', name: 'Atmospheric and cinematic', count: 2, character: 'Led by light, material and mood. The subject feels staged.' },
  { temper: 'expressive', name: 'Experimental and hand-led', count: 3, character: 'Led by gesture and personality. It risks more to be remembered.' },
];

const STOP = new Set('a an and are as at be by for from in into is it its not of on or our that the their this to with no very'.split(' '));
const tokens = t => String(t || '').toLowerCase().split(/[^a-z0-9-]+/).filter(w => w.length > 2 && !STOP.has(w));

function haystack(s) {
  return tokens([s.name, s.definition, s.mood, s.applications.join(' '), s.tags.join(' '), s.imagery, s.principles.join(' '), s.reading].join(' '));
}

// Words match on a shared stem, so "photographer" finds "photography".
const stem = w => w.replace(/-/g, '').slice(0, 6);
const matches = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && stem(a) === stem(b));

// Plain brief words mapped to the vocabulary the glossary uses.
const LEXICON = {
  serious: ['rational', 'functional', 'sober', 'grave', 'formal', 'structure'], observational: ['documentary', 'photography', 'honest', 'plain'],
  documentary: ['documentary', 'photography', 'honest', 'raw'], photographer: ['photography', 'image-led', 'documentary'], photography: ['image-led', 'documentary'],
  contemporary: ['modernist', 'modern'], modern: ['modernist'], minimal: ['minimal', 'quiet'], clean: ['clear', 'minimal'],
  calm: ['calm', 'quiet'], quiet: ['quiet', 'calm'], loud: ['loud', 'bold'], energetic: ['loud', 'bold', 'playful'], bold: ['bold', 'stark'],
  playful: ['playful', 'fun'], fun: ['playful', 'fun'], luxury: ['luxury', 'elegant'], premium: ['luxury', 'elegant'], elegant: ['elegant'],
  technical: ['technical', 'data', 'tool'], data: ['data', 'technical'], nature: ['natural', 'botanical'], natural: ['natural', 'earthy'],
  handmade: ['handmade', 'craft'], vintage: ['vintage', 'retro'], retro: ['retro'], dark: ['dark'], night: ['night', 'dark'], nocturnal: ['night', 'dark'],
  music: ['music'], electronic: ['music', 'neon', 'tech'], fashion: ['fashion'], editorial: ['editorial'], cinematic: ['cinematic'], dramatic: ['dramatic'],
  honest: ['honest', 'raw'], warm: ['warm'], friendly: ['friendly'], children: ['children'], kids: ['children'], tea: ['ceramic', 'calm'],
};

const DELIVERABLE_HINTS = {
  Website: ['portfolio', 'editorial', 'grid', 'product'], App: ['app', 'tool', 'interface', 'product'], 'Landing page': ['product', 'launch', 'campaign'],
  Brand: ['identity', 'brand', 'system'], Poster: ['poster'], Editorial: ['editorial', 'magazine', 'books'], Packaging: ['packaging'],
  Presentation: ['grid', 'clear'], Social: ['campaign', 'fashion'], Other: [],
};

// Terms that follow "no", "avoid" or "without" count against a style that features them.
function bannedTerms(text) {
  const out = new Set();
  const re = /\b(?:no|not|avoid|without|never)\s+([^.,;\n]+)/gi;
  let m;
  while ((m = re.exec(text))) tokens(m[1]).forEach(t => out.add(t));
  return out;
}

export function scoreStyles(input) {
  const words = tokens([input.idea, input.communicate].join(' ').replace(/\b(?:not|no|never)\s+\w+/gi, ''));
  const positive = [...new Set([...words, ...words.flatMap(w => LEXICON[w] || [])])];
  const notWords = tokens(((input.idea || '') + ' ' + (input.communicate || '')).match(/\b(?:not|no|never)\s+\w+/gi)?.join(' ') || '');
  const hints = DELIVERABLE_HINTS[input.deliverable] || [];
  const banned = new Set([...bannedTerms(input.constraints || ''), ...tokens(input.exclusions), ...notWords.filter(w => !['not', 'no', 'never'].includes(w))]);
  return STYLES.map(s => {
    const hay = haystack(s);
    let score = 0;
    for (const w of positive) if (hay.some(h => matches(h, w))) score += 1;
    for (const w of hints) if (hay.some(h => matches(h, w))) score += 0.5;
    for (const w of banned) if (s.tags.some(t => t.split(/\s+/).some(x => matches(x, w)))) score -= 3;
    return { style: s, score };
  });
}

function pickPartners(lead, pool, count) {
  const chosen = [lead];
  while (chosen.length < count) {
    const covered = new Set(chosen.flatMap(c => c.style.leads));
    const candidates = pool
      .filter(p => !chosen.includes(p) && !chosen.some(c => c.style.contrast.includes(p.style.name)))
      .map(p => ({ p, value: p.score * 2 + (lead.style.related.includes(p.style.name) ? 2 : 0) + p.style.leads.filter(d => !covered.has(d)).length * 0.6 }))
      .sort((a, b) => b.value - a.value || a.p.style.order - b.p.style.order);
    if (!candidates.length) break;
    chosen.push(candidates[0].p);
  }
  return chosen;
}

const SPLITS = { 1: [100], 2: [60, 40], 3: [50, 30, 20] };

// `round` moves to the next-best lead styles, so pressing again gives new directions.
export function surpriseDirections(input, round = 0) {
  const scored = scoreStyles(input);
  // Choose the three leads first, so one direction never borrows another's best style as a partner.
  const leads = [];
  for (const slot of SLOTS) {
    const pool = scored.filter(s => s.style.temper === slot.temper).sort((a, b) => b.score - a.score || a.style.order - b.style.order);
    const ok = pool.filter(p => p.score > -2);
    const list = ok.length ? ok : pool;
    leads.push(list[round % list.length]);
  }
  const used = new Set(leads.map(l => l.style.name));
  return SLOTS.map((slot, i) => {
    const free = scored.filter(p => !used.has(p.style.name) && p.score > -2);
    const chosen = pickPartners(leads[i], free, slot.count);
    chosen.forEach(c => used.add(c.style.name));
    const selection = chosen.map((c, k) => ({ name: c.style.name, weight: SPLITS[chosen.length][k] }));
    return describe(slot, selection, input);
  });
}

function describe(slot, selection, input) {
  const { members } = resolveFusion(selection);
  const first = members[0];
  const second = members[1];
  const subject = (input.idea || '').trim();
  const rationale = `${first.name} gives ${subject ? 'this idea' : 'the work'} ${first.style.principles[0].toLowerCase()} and ${first.style.principles[1].toLowerCase()}.` +
    (second ? ` ${second.name} adds ${second.style.principles[0].toLowerCase()} in the areas it controls.` : '');
  const risk = `Likely failure: ${first.style.misreadings[0].toLowerCase()}.${second ? ` Keep ${second.name} to its assigned roles, or the result becomes a costume.` : ''}`;
  return {
    name: slot.name,
    temper: slot.temper,
    styles: members.map(m => ({ name: m.name, weight: m.share, role: m.controls.join(', ').toLowerCase() })),
    rationale,
    character: slot.character,
    risk,
  };
}

export const DIRECTIONS_SCHEMA_HINT = `{"directions":[{"name":string,"styles":[{"name":canonical style name,"weight":number,"role":string}],"rationale":string,"character":string,"risk":string}]}`;

export function directionMessages(input) {
  const index = STYLES.map(s => `${s.name} | ${s.family} | ${s.temper} | leads: ${s.leads.join(', ')} | ${s.definition}`).join('\n');
  return {
    system: `You are an art director choosing style fusions from a fixed glossary. Return JSON only, matching ${DIRECTIONS_SCHEMA_HINT}.
Rules: exactly 3 directions that are genuinely different in structure and temperament, not variations of one fashionable look. Each uses 1 to 3 styles from the glossary, spelled exactly. Weights in each direction total 100. "role" says which design dimensions the style controls. "risk" states a specific likely failure. Respect the designer's constraints and exclusions. No praise or marketing language.`,
    user: `Idea: ${input.idea || '(none)'}\nDeliverable: ${input.deliverable || '(none)'}\nCommunicate: ${input.communicate || '(none)'}\nConstraints: ${input.constraints || '(none)'}\nExclusions: ${input.exclusions || '(none)'}\n\nGlossary:\n${index}`,
  };
}

// Model output is untrusted: names must exist, sizes must fit, and directions must differ.
export function parseDirections(text) {
  const start = text.indexOf('{'); const end = text.lastIndexOf('}');
  if (start < 0 || end < 0) throw new Error('The model did not return JSON.');
  let parsed;
  try { parsed = JSON.parse(text.slice(start, end + 1)); } catch { throw new Error('The model returned malformed JSON.'); }
  const list = parsed.directions;
  if (!Array.isArray(list) || list.length !== 3) throw new Error('The model did not return exactly three directions.');
  const out = list.map(d => {
    if (!Array.isArray(d.styles) || !d.styles.length || d.styles.length > MAX_STYLES) throw new Error(`Direction "${d.name}" does not have 1 to 3 styles.`);
    for (const s of d.styles) if (!styleByName(s.name)) throw new Error(`The model named a style that is not in the glossary: "${s.name}".`);
    const shares = normaliseWeights(d.styles.map(s => s.weight));
    return {
      name: String(d.name || 'Direction'), rationale: String(d.rationale || ''), character: String(d.character || ''), risk: String(d.risk || ''),
      styles: d.styles.map((s, i) => ({ name: s.name, weight: shares[i], role: String(s.role || '') })),
    };
  });
  const keys = out.map(d => d.styles.map(s => s.name).sort().join('+'));
  if (new Set(keys).size !== 3) throw new Error('The model repeated the same fusion. Ask again.');
  return out;
}
