// Builds the art-direction prompt from the brief and the glossary. No model required.
// The same structure is what a model is asked to follow, so the output stays inspectable.
import { resolveFusion } from './fusion.js';

export const DELIVERABLES = ['Website', 'App', 'Landing page', 'Brand', 'Poster', 'Editorial', 'Packaging', 'Presentation', 'Social', 'Other'];
const SCREEN = new Set(['Website', 'App', 'Landing page']);
const FILLER = /\b(award[- ]winning|stunning|behance|dribbble|4k|8k|trending|masterpiece|world[- ]class|beautiful)\b/i;

export const SECTION_TITLES = [
  'Objective', 'Audience or context', 'Content and information hierarchy', 'Composition and layout',
  'Style interpretation and assigned roles', 'Typography', 'Colour', 'Imagery', 'Materials and texture',
  'Components or interface treatment', 'Interaction and motion', 'Responsive behaviour', 'Constraints',
  'Anti-patterns', 'Final deliverable',
];

export const hasFiller = text => FILLER.test(text);

const FINAL = {
  Website: 'The primary page as one complete desktop frame, 1440 wide.',
  App: 'The primary screen of the app as one complete frame, at the size the idea implies.',
  'Landing page': 'The full landing page as one desktop frame, 1440 wide.',
  Brand: 'A brand sheet: mark, type, colour and one applied example, on one frame.',
  Poster: 'One poster at a standard portrait format, 24 x 36 in proportion.',
  Editorial: 'One opening spread and one continuing spread.',
  Packaging: 'The front face of the pack and its main panels, flat.',
  Presentation: 'A title slide and two content slides at 16:9.',
  Social: 'One post at 4:5 and one story at 9:16.',
  Other: 'One complete frame that shows the idea at its intended size.',
};

function owner(fusion, dim) { return fusion.members.find(m => fusion.roles[dim] === m.name); }

function line(fusion, dim, field, label) {
  const m = owner(fusion, dim);
  if (!m) return '';
  const text = m.style[field];
  if (fusion.members.length < 2) return label ? `${label}: ${lower(text)}` : text;
  return label ? `${label}, led by ${m.name}: ${lower(text)}` : `Led by ${m.name}. ${text}`;
}

// Brief text without trailing punctuation, so sentences built around it read cleanly.
const clause = t => String(t || '').trim().replace(/[.\s]+$/, '');
const objectPhrase = t => clause(t).replace(/^(A|An|The)\s/, w => w.toLowerCase());

// A secondary style may add one specific behaviour without taking control.
function accent(fusion, dim, field) {
  const own = owner(fusion, dim);
  const other = fusion.members.find(m => m !== own && (m.style.leads.includes(dim) || m.style.supports.includes(dim)));
  if (!other) return '';
  return ` ${other.name} may contribute only within that system: ${lower(other.style[field])}`;
}
const lower = t => (/^[A-Z][a-z]/.test(t) && !/^[A-Z][a-z]+ [A-Z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

function roleLine(m) {
  const controls = m.controls.length ? m.controls.join(', ').toLowerCase() : 'no dimensions directly';
  const note = m.note ? ` Designer's note: ${m.note}` : '';
  return `- ${m.name} (${m.share}%) controls ${controls}. ${m.style.reading}${note}`;
}

export function buildPrompt(input) {
  const { idea = '', deliverable = '', communicate = '', styles = [], overrides = {}, constraints = '', exclusions = '' } = input;
  const fusion = resolveFusion(styles, overrides);
  const screen = SCREEN.has(deliverable);
  const sec = [];
  const add = (title, body) => { if (body && body.trim()) sec.push({ title, body: body.trim() }); };

  add('Objective', [`Design ${objectPhrase(idea) || 'the piece described below'}.`, deliverable ? `Deliverable type: ${deliverable}.` : ''].filter(Boolean).join(' '));
  add('Audience or context', communicate.trim()
    ? `It must communicate: ${clause(communicate)}. No further audience has been specified, so do not invent one.`
    : 'No audience or message has been specified. Work only from the objective and do not invent a target audience.');

  if (fusion.members.length) {
    add('Content and information hierarchy', `${line(fusion, 'hierarchy', 'hierarchy')} Use only content implied by the objective. Mark anything assumed as placeholder content rather than inventing facts, names or figures.`);
    add('Composition and layout', `${line(fusion, 'composition', 'layout')}${accent(fusion, 'composition', 'layout')}\n${line(fusion, 'geometry', 'geometry', 'Geometry')}\n${line(fusion, 'spacing', 'spacing', 'Spacing')}`);
    add('Style interpretation and assigned roles', [
      'Treat this as one art-directed system. Each style has a defined job. Do not blend them evenly or decorate with their historical motifs.',
      ...fusion.members.map(roleLine),
      fusion.members.length > 1 ? `Where they disagree, the style assigned to that dimension decides. ${line(fusion, 'mood', 'mood', 'Overall mood')}` : `Overall mood: ${fusion.members[0].style.mood}`,
    ].join('\n'));
    add('Typography', `${line(fusion, 'typography', 'typography')}${accent(fusion, 'typography', 'typography')} Use one clear type scale. All text must be live text.`);
    add('Colour', `${line(fusion, 'colour', 'colour')}${accent(fusion, 'colour', 'colour')} Define colours as named tokens and check text contrast.`);
    add('Imagery', `${line(fusion, 'imagery', 'imagery')}${accent(fusion, 'imagery', 'imagery')}`);
    add('Materials and texture', `${line(fusion, 'materials', 'materials')}${accent(fusion, 'materials', 'materials')}`);
    add('Components or interface treatment', `${line(fusion, 'components', 'components')} Decoration: ${lower(owner(fusion, 'components').style.decoration)} Build repeating parts as reusable components with auto layout.`);
    if (screen) {
      const motion = owner(fusion, 'motion'); const interaction = owner(fusion, 'interaction');
      add('Interaction and motion', interaction === motion
        ? line(fusion, 'interaction', 'interaction')
        : `${line(fusion, 'interaction', 'interaction', 'Interaction')}\n${line(fusion, 'motion', 'interaction', 'Motion')}`);
      add('Responsive behaviour', 'Keep the hierarchy and the assigned style roles intact at narrower widths. Reflow rather than shrink. Do not design extra breakpoints unless they are asked for.');
    }
  }

  add('Constraints', constraints.trim()
    ? `These come from the designer and override every style rule above:\n${constraints.trim()}`
    : '');
  const avoid = [...new Set(fusion.members.flatMap(m => m.style.avoid))];
  const anti = [
    exclusions.trim() ? `Explicit exclusions from the designer: ${exclusions.trim()}` : '',
    ...fusion.members.map(m => `- Do not read ${m.name} as: ${m.style.misreadings.map(lower).join('; ')}.`),
    ...avoid.map(a => `- Avoid: ${lower(a)}.`),
  ].filter(Boolean).join('\n');
  add('Anti-patterns', anti);
  add('Final deliverable', `${FINAL[deliverable] || FINAL.Other} Use named layers, real text, auto layout where it helps, and tokens for colour and type so the result stays editable.`);

  return sec.map((s, i) => `${i + 1}. ${s.title}\n${s.body}`).join('\n\n');
}

// Instructions for a model that rewrites the draft. It receives the draft as source material,
// so the roles and constraints come from the glossary, not from whatever the model recalls.
export function modelMessages(input) {
  const draft = buildPrompt(input);
  const system = `You write art-direction prompts for designers. Rewrite the draft you are given into one concise, practical prompt that reads as a single design system.

Rules:
- Keep this section order, using the same numbered headings, and leave out a section only if the draft leaves it out: ${SECTION_TITLES.join('; ')}.
- Keep every assigned role: each style controls exactly the dimensions the draft gives it.
- Translate style names into concrete design behaviour. Prefer underlying principles to historical motifs.
- Preserve the designer's constraints and exclusions word for word.
- Be specific and implementation-aware. Do not invent requirements, audiences, content, facts or brand names.
- No empty praise or marketing language. Never use: award-winning, stunning, Behance, Dribbble, 4K, masterpiece, world-class.
- Output only the prompt. No preamble, no closing remarks, no markdown fences.
- The draft already contains the decisions. Keep any private reasoning brief and spend your output on the prompt itself.`;
  return { system, user: `Draft to rewrite:\n\n${draft}` };
}

// Local models often emit reasoning tags. These never belong in a prompt.
export function cleanModelText(text) {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/i, '')
    .replace(/^```[a-z]*\n?|\n?```$/g, '')
    .trim();
}
