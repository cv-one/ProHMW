// Global UI state that lives outside the data: dialogs, toasts, the command
// palette and the "update available" banner.
import { emitter } from './emitter.js';
import { currentRoute } from './router.js';

export const uiChanged = emitter();
export const ui = {
  modal: null,      // { render(close) => vnode, wide?: bool }
  toasts: [],       // [{ id, text }]
  palette: false,
  update: null,     // { worker, releases }
  discard: null,    // "discard changes?" question open: the close function to run on yes
};
const set = (patch) => { Object.assign(ui, patch); uiChanged.emit(); };

/** Open a dialog. `render(close)` returns its content. Resolves with close(value). */
export function openModal(render, opts = {}) {
  return new Promise((resolve) => {
    const close = (value) => { dirty = false; set({ modal: null, discard: null }); resolve(value); };
    dirty = false;
    set({ modal: { render, close, path: currentRoute().path, ...opts }, discard: null });
  });
}
export const closeModal = () => ui.modal && ui.modal.close();

// Something was typed or chosen in the open dialog. Closing it then by clicking
// next to it, Escape or ✕ asks first, so nothing is lost by accident.
let dirty = false;
export const markModalDirty = () => { dirty = true; };
export const isModalDirty = () => dirty;

/** Close the dialog (with `fn`, default: plain close) – after asking, if it has unsaved input. */
export function requestCloseModal(fn = closeModal) {
  if (!ui.modal) return;
  if (dirty) set({ discard: fn }); else fn();
}
/** Answer to "discard changes?": true closes the dialog, false keeps editing. */
export function answerDiscard(yes) {
  const fn = ui.discard;
  set({ discard: null });
  if (yes && fn) fn();
}

let toastId = 0;
export function toast(text, ms = 2600) {
  const t = { id: ++toastId, text };
  set({ toasts: [...ui.toasts, t] });
  setTimeout(() => set({ toasts: ui.toasts.filter((x) => x !== t) }), ms);
}

export const setPalette = (open) => set({ palette: open });
export const setUpdate = (update) => set({ update });
