import p1 from './part1.js';
import p2 from './part2.js';
import p3 from './part3.js';
import p4 from './part4.js';
import p5 from './part5.js';
import p6 from './part6.js';

export const SOURCE = {
  title: '50 Design Styles Every Designer Should Know for Better Prompting',
  author: 'Himanshu Bhardwaj',
  publication: 'UX Planet',
  date: '1 August 2025',
  url: 'https://uxplanet.org/50-design-styles-every-designer-should-know-for-better-prompting-56c09d55db62',
};

// Exact canonical names in source order. The integrity test compares the data against this list.
export const CANONICAL = [
  'Neoclassical', 'Baroque', 'Aurora', 'Ethereal', 'Filigree', 'Acanthus', 'Anthropomorphic', 'Pixel Art',
  'Conceptual Sketch', 'Luxury Typography', 'Japandi', 'Memphis', 'Bohemian', 'Shabby Chic',
  'Farmhouse / Cottagecore', 'Victorian', 'Art Deco', 'Art Nouveau', 'Mystical Western', 'Kitsch', 'Y2K',
  'Bauhaus', 'Brutalism', 'Cybercore', 'Synthwave', 'Vaporwave', 'Pop Art', 'Bento Box', 'Graffiti', 'Tenebrism',
  'Gothic', 'Pointillism', 'Mixed Media', 'Steampunk', 'Kawaii', 'Coquette', 'Surrealism', 'Utilitarian',
  'Mid-Century', 'Scrapbook', 'Neo Frutiger Aero', 'Dark Magic Academia', 'Light Academia', 'Wabi Sabi',
  'South West / Wild West', 'Nautical', 'Rebus', 'Glassmorphism', 'Modular Typography', 'Neo-Brutalism',
  'Australian New Wave Print',
];

export const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const STYLES = [...p1, ...p2, ...p3, ...p4, ...p5, ...p6].map((s, i) => ({ ...s, id: slug(s.name), order: i + 1 }));

export const FAMILIES = [...new Set(STYLES.map(s => s.family))].sort();

const byName = new Map(STYLES.map(s => [s.name, s]));
const byId = new Map(STYLES.map(s => [s.id, s]));
export const styleByName = name => byName.get(name);
export const styleById = id => byId.get(id);

// Plain-text search across name, characteristics and uses.
export function searchStyles(query, list = STYLES) {
  const terms = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return list;
  return list.filter(s => {
    const hay = [s.name, s.family, s.definition, s.clue, s.mood, s.colour, s.typography, ...s.tags, ...s.applications, ...s.principles].join(' ').toLowerCase();
    return terms.every(t => hay.includes(t));
  });
}
