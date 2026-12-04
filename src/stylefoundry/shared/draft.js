// Rules for the prompt being reviewed. Regeneration never silently replaces edited text.

export const emptyDraft = () => ({
  idea: '', deliverable: 'Website', communicate: '', styles: [], overrides: {}, constraints: '', exclusions: '',
  text: '', generatedText: '', previousText: null, generatedBy: null, savedId: null, savedName: null,
});

export const isEdited = draft => Boolean(draft.text) && draft.text !== draft.generatedText;

// Returns the draft with the new text in place and the old text kept for one step of undo.
export function applyGenerated(draft, text, generatedBy) {
  return { ...draft, previousText: draft.text || null, text, generatedText: text, generatedBy };
}

export function restorePrevious(draft) {
  if (draft.previousText == null) return draft;
  return { ...draft, text: draft.previousText, previousText: draft.text };
}

// The record written to Saved. Only an explicit Save calls this.
export function toSavedPrompt(draft, name) {
  return {
    name, idea: draft.idea, deliverable: draft.deliverable, communicate: draft.communicate,
    styles: draft.styles.map(s => ({ name: s.name, weight: s.weight, note: s.note || '' })),
    overrides: draft.overrides || {}, constraints: draft.constraints, exclusions: draft.exclusions,
    text: draft.text, model: draft.generatedBy || null,
  };
}

export function draftFromSaved(saved) {
  return {
    ...emptyDraft(), idea: saved.idea || '', deliverable: saved.deliverable || 'Website', communicate: saved.communicate || '',
    styles: saved.styles || [], overrides: saved.overrides || {}, constraints: saved.constraints || '', exclusions: saved.exclusions || '',
    text: saved.text || '', generatedText: saved.text || '', generatedBy: saved.model || null, savedId: saved.id, savedName: saved.name,
  };
}

const FIGMA_URL = /^https:\/\/(?:www\.)?figma\.com\/(design|file)\/([A-Za-z0-9]{10,})(?:[/?#].*)?$/;

export function parseFigmaUrl(url) {
  const m = FIGMA_URL.exec(String(url || '').trim());
  return m ? { url: m[0], fileKey: m[2] } : null;
}

// A plain sentence shown before anything is written.
export function describeTarget(target) {
  if (target.kind === 'new-file') return `A new Figma file named "${target.name}" in your drafts.`;
  if (target.kind === 'new-page') return `A new page named "${target.name}" added to the existing file ${target.url}. Other pages stay untouched.`;
  if (target.kind === 'draft-area') return `A new page named "${target.name}" in your draft file ${target.url}. Other pages stay untouched.`;
  return 'No target chosen.';
}

export function targetProblem(target) {
  if (!target || !target.kind) return 'Choose a target.';
  if (!String(target.name || '').trim()) return 'Enter a name for the file or page.';
  if (target.kind !== 'new-file' && !parseFigmaUrl(target.url)) return 'Enter a valid Figma file URL, such as https://www.figma.com/design/abc123.../Name';
  return null;
}
