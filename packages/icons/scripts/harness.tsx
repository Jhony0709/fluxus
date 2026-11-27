// What verify-icons.mjs mounts: the React binding under StrictMode.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { copy, iconMarkup, menu } from '../src/index';
import { Icon } from '../src/react';

function App() {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <>
      <button id="r-menu" type="button" aria-expanded={open} aria-label="Menú" onClick={() => setOpen((o) => !o)}>
        <Icon icon={menu} />
      </button>
      <button id="r-copy" type="button" aria-label="Copiar" onClick={() => setDone((d) => !d)}>
        <Icon icon={copy} state={done ? 'done' : undefined} />
      </button>
    </>
  );
}

Object.assign(window, {
  mountIcons(el: HTMLElement) {
    const root = createRoot(el);
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    return () => root.unmount();
  },
  serverIcon: () => renderToString(<Icon icon={copy} state="done" label="Copiado" />),
  staticIcon: () => iconMarkup(copy, { state: 'done', label: 'Copiado' }),
});
