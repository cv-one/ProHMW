// Domain constants: entry types, statuses, default trades.
// Labels live in i18n.js under the matching keys (e.g. 'entry.offer').

/** Activity log entry types for a company. */
export const ENTRY_TYPES = [
  { id: 'inquiry',     icon: 'send',     wait: true, waitDays: 7,  status: 'contacted' },
  { id: 'call',        icon: 'phone',                                status: 'contacted' },
  { id: 'email',       icon: 'mail',                                 status: 'contacted' },
  { id: 'appointment', icon: 'calendar', wait: true, waitDays: 14, status: 'visit', time: true },
  { id: 'offer',       icon: 'euro',     amount: true,               status: 'offer',   closes: true },
  { id: 'followup',    icon: 'repeat',   wait: true, waitDays: 5 },
  { id: 'order',       icon: 'check',    amount: true,               status: 'hired',   closes: true },
  { id: 'rejection',   icon: 'x',                                    status: 'declined', closes: true },
  { id: 'note',        icon: 'note' },
];
export const entryType = (id) => ENTRY_TYPES.find((x) => x.id === id) || ENTRY_TYPES[ENTRY_TYPES.length - 1];

/** Company pipeline. Order matters: adding entries only moves a company forward. */
export const COMPANY_STATUS = ['new', 'contacted', 'visit', 'offer', 'hired', 'declined'];

export function nextCompanyStatus(current, entryTypeId) {
  const target = entryType(entryTypeId).status;
  if (!target) return current;
  if (target === 'hired' || target === 'declined') return target;
  if (current === 'hired' || current === 'declined') return current;
  return COMPANY_STATUS.indexOf(target) > COMPANY_STATUS.indexOf(current || 'new') ? target : current;
}

export const TRADE_STATUS = ['planning', 'quotes', 'hired', 'progress', 'done'];

export const TRADE_ICONS = ['plan', 'bath', 'kitchen', 'brush', 'bolt', 'floor', 'tools', 'window', 'door', 'water', 'heat', 'box'];
export const TRADE_COLORS = ['#4fc1ff', '#f0a35e', '#c586c0', '#d7ba7d', '#89d185', '#f48771', '#4ec9b0', '#9cdcfe', '#b5a8ff', '#cccccc'];

// `added`: introduced later; existing projects get it once on update (see store.addNewDefaultTrades).
export const DEFAULT_TRADES = [
  { key: 'planning',   icon: 'plan',    color: '#4ec9b0', added: '0.7.0' }, // surveys, architects, consultants
  { key: 'bathroom',   icon: 'bath',    color: '#4fc1ff' },
  { key: 'kitchen',    icon: 'kitchen', color: '#f0a35e' },
  { key: 'walls',      icon: 'brush',   color: '#c586c0' },
  { key: 'electrical', icon: 'bolt',    color: '#d7ba7d' },
  { key: 'floors',     icon: 'floor',   color: '#89d185' },
];

export const ASSIGNEES = ['me', 'partner', 'both'];

/** Categories of the "General" page: everything about the flat that isn't the renovation. */
export const CONTACT_CATEGORIES = [
  { id: 'management', icon: 'building' },  // property management, owners' association
  { id: 'insurance', icon: 'shield' },     // home, legal, liability insurance
  { id: 'utilities', icon: 'bolt' },       // electricity, gas, water, internet
  { id: 'authority', icon: 'pin' },        // municipality, tax office, land register
  { id: 'finance', icon: 'euro' },         // bank, loan, notary
  { id: 'services', icon: 'tools' },       // chimney sweep, caretaker, cleaning
  { id: 'neighbours', icon: 'user' },
  { id: 'other', icon: 'box' },
];
export const contactCategory = (id) => CONTACT_CATEGORIES.find((c) => c.id === id) || null;
