// Every piece of text the dialog shows. A site can replace any of them with the `text` option.
// {name} parts are filled in by the widget.
export const TEXT = {
  button: 'Report a bug',
  close: 'Close',
  title: 'Title',
  description: 'What went wrong?',
  screenshots: 'Screenshots',
  screenshotsHint: 'A screenshot shows everything that is visible. Text masking does not apply to pictures, so black out private parts yourself.',
  capture: 'Capture screen',
  attach: 'Attach image',
  attachHint: 'You can also paste an image here, or drop one on this window.',
  details: 'Collected details',
  detailsHint: 'Emails, tokens and long numbers are masked by pattern, which can miss things. Remove anything you do not want to share.',
  restore: 'Restore removed',
  remove: 'Remove',
  removeItem: 'Remove {item}',
  removed: 'Removed',
  nothing: 'Nothing collected.',
  preview: 'Exactly what will be shared',
  previewText: 'Exact report text',
  markdown: 'Markdown',
  json: 'JSON',
  shotsInZip: 'Screenshots above are included in the zip.',
  shotsInZipAndSend: 'Screenshots above are included in the zip and when you send.',
  send: 'Send',
  copy: 'Copy text',
  saveMarkdown: 'Save Markdown',
  saveJson: 'Save JSON',
  saveZip: 'Save zip',
  issueOption: '{tracker} issue',
  issueButton: '{tracker} issue…',
  issueContinue: 'Continue to {tracker}',
  issueCheck: 'Check the issue text above, then continue to {tracker}.',
  issueOpened: '{tracker} opened in a new tab. Nothing is posted until you submit it there.',
  issuePublic: 'This goes to {place}. Anyone who can see that project can read the issue once you submit it there.',
  issueOmitted: 'Older entries that do not fit in the link: {n}. Copy or save the full report to include them.',
  issueShortened: 'Your description was shortened too.',
  issueImages: 'Images cannot travel in a link: save the zip, then drag the images into the issue.',
  saved: 'Saved to your downloads.',
  saveFailed: 'The file could not be saved.',
  copied: 'Copied.',
  copyBlocked: 'Copying is blocked here. The text is selected, so you can copy it by hand.',
  sending: 'Sending…',
  sent: 'Sent. Thank you.',
  sendFailed: 'Sending failed. Your report is still here, and you can save or copy it.',
  captureDenied: 'Screen capture was cancelled or is not allowed here. You can attach an image instead.',
  captureFailed: 'Screen capture did not work. You can attach an image instead.',
  imageUnreadable: 'That file could not be read as an image.',
  imageUnsaved: 'That image could not be saved.',
  editTitle: 'Edit screenshot',
  editHint: 'Cover anything private with Black out before you continue. It replaces those pixels for good. Crop cuts away everything outside the box.',
  tools: 'Drawing tools',
  blackout: 'Black out',
  arrow: 'Arrow',
  box: 'Box',
  pen: 'Pen',
  label: 'Text',
  crop: 'Crop',
  undo: 'Undo',
  redo: 'Redo',
  covered: 'Areas covered for you because they look private: {n}. Check the picture, as some can be missed.',
  labelText: 'Text to place',
  labelMissing: 'Type the text first, then choose where it goes.',
  canvas: 'Screenshot. Drag to draw, or use the arrow keys to move the marker, Enter to start a shape and Enter again to finish it.',
  shapeAdded: '{tool} added',
  shapeStarted: '{tool} started. Move with the arrow keys, then press Enter.',
  shapeCancelled: 'Shape cancelled',
  shapeRemoved: 'Last shape removed',
  shapeRestored: 'Shape restored',
  position: '{x}% across, {y}% down',
  discard: 'Discard image',
  useImage: 'Use this image',
};

/** Returns t(key, values). Unknown keys in `custom` are ignored with a warning. */
export function createText(custom = {}) {
  const text = { ...TEXT };
  for (const [key, value] of Object.entries(custom || {})) {
    if (Object.hasOwn(TEXT, key) && typeof value === 'string') text[key] = value;
    else console.warn(`MaskedBug: text.${key} is not a known text, or is not a string`);
  }
  return (key, values = {}) => text[key].replace(/\{(\w+)\}/g, (whole, name) => (name in values ? String(values[name]) : whole));
}

/** Texts from a language file, which has to be loaded before the widget starts. */
export function languageOf(code) {
  const loaded = globalThis.MaskedBugLang || {};
  if (Object.hasOwn(loaded, code)) return loaded[code];
  console.warn(`MaskedBug: no texts for "${code}". Load lang/${code}.js first. Using English.`);
  return null;
}
