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
};
const set = (patch) => { Object.assign(ui, patch); uiChanged.emit(); };

/** Open a dialog. `render(close)` returns its content. Resolves with close(value). */
export function openModal(render, opts = {}) {
  return new Promise((resolve) => {
    const close = (value) => { set({ modal: null }); resolve(value); };
    set({ modal: { render, close, path: currentRoute().path, ...opts } });
  });
}
export const closeModal = () => ui.modal && ui.modal.close();

let toastId = 0;
export function toast(text, ms = 2600) {
  const t = { id: ++toastId, text };
  set({ toasts: [...ui.toasts, t] });
  setTimeout(() => set({ toasts: ui.toasts.filter((x) => x !== t) }), ms);
}

export const setPalette = (open) => set({ palette: open });
export const setUpdate = (update) => set({ update });
