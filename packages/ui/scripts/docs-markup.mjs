// The markup of the navigation the pages of docs/ share: what `<Nav>` and `<NavItem>` render, written as HTML.
const svg = (d) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  inbox: svg('<path d="M3 11l2.2-6h9.6L17 11v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M3 11h4l1 2h4l1-2h4"/>'),
  film: svg('<rect x="3" y="4" width="14" height="12" rx="2"/><path d="M8.5 7.8v4.4l3.6-2.2z"/>'),
  calendar: svg('<rect x="3" y="4.5" width="14" height="12" rx="2"/><path d="M3 8.5h14M7 3v3M13 3v3"/>'),
  kit: svg('<circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r="2"/>'),
  accounts: svg('<circle cx="10" cy="7" r="3"/><path d="M4 16.5c.8-3 3-4.5 6-4.5s5.200 1.500 6 4.500"/>'),
  fold: svg('<path d="M12 5l-5 5 5 5"/>'),
};
export const ITEMS = [
  ['inbox', 'Bandeja'],
  ['film', 'Episodios'],
  ['calendar', 'Agenda'],
  ['kit', 'Kit'],
  ['accounts', 'Cuentas'],
];

/** One item. `key` names its parts, which have to be different in every item of a cell. */
export const navItem = (key, icon, label, { current = false, tag = 'a', attrs = '', extra = '' } = {}) =>
  `<${tag} class="fx-nav-item${extra ? ` ${extra}` : ''}"${tag === 'a' ? ' href="#"' : ' type="button"'}${current ? ' aria-current="page"' : ''}${attrs ? ` ${attrs}` : ''}><span class="fx-nav-item__icon" data-fx-part="${key}-icon" aria-hidden="true">${icon}</span><span class="fx-nav-item__label" data-fx-part="${key}-label">${label}</span></${tag}>`;

/** A whole navigation. */
export const nav = ({ id, label, current = 1, shape, start = '', end = '', prefix = 'nav' }) =>
  `<nav class="fx-nav" id="${id}" aria-label="${label}"${shape ? ` data-fx-nav="${shape}"` : ''}>${start ? `<div class="fx-nav__start">${start}</div>` : ''}<ul class="fx-nav__list" role="list">${ITEMS.map(
    ([icon, text], i) => `<li>${navItem(`${prefix}-${icon}`, ICONS[icon], text, { current: i === current })}</li>`,
  ).join('')}</ul>${end ? `<div class="fx-nav__end">${end}</div>` : ''}</nav>`;
