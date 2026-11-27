// The page docs/confirm.html, in React (production) and StrictMode: what verify-confirm.mjs checks.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { refresh, trash, wand } from '@fluxus-ui/icons';
import { Icon } from '@fluxus-ui/icons/react';
import { Button, ConfirmButton } from '../src/react';

const count: Record<string, number> = {};
const hit = (key: string) => () => void (count[key] = (count[key] ?? 0) + 1);
Object.assign(window, { confirmed: count });

function Pending() {
  const [busy, setBusy] = useState(false);
  return (
    <ConfirmButton
      icon={<Icon icon={refresh} />}
      confirm="Confirmar ≈ 0,08 US$"
      cancel="Cancelar"
      disabled={busy}
      onConfirm={() => {
        hit('busy')();
        setBusy(true);
        setTimeout(() => setBusy(false), 1500);
      }}
    >
      {busy ? 'Ejecutándose…' : 'Repetir · ≈ 0,08 US$'}
    </ConfirmButton>
  );
}

const rows: Array<[string, () => JSX.Element]> = [
  [
    'run',
    () => (
      <div className="c-row">
        <ConfirmButton icon={<Icon icon={refresh} />} confirm="Confirmar ≈ 0,54 US$" cancel="Cancelar" onConfirm={hit('run')}>
          Repetir · ≈ 0,54 US$
        </ConfirmButton>
        <Button id="after">Lo que va después</Button>
      </div>
    ),
  ],
  [
    'gradient',
    () => (
      <div className="c-row c-yolk">
        <ConfirmButton variant="primary" icon={<Icon icon={wand} />} confirm="Confirmar ≈ 0,35 US$" cancel="Cancelar" onConfirm={hit('gradient')}>
          Generar la agenda · ≈ 0,35 US$
        </ConfirmButton>
      </div>
    ),
  ],
  [
    'delete',
    () => (
      <div className="c-row">
        <ConfirmButton icon={<Icon icon={trash} />} confirm="Borrar" confirmVariant="danger" cancel="Cancelar" onConfirm={hit('delete')}>
          Borrar
        </ConfirmButton>
      </div>
    ),
  ],
  [
    'quick',
    () => (
      <div className="c-row">
        <ConfirmButton timeout={1500} confirm="Confirmar" cancel="Cancelar" onConfirm={hit('quick')}>
          Se cierra solo en 1,5 s
        </ConfirmButton>
      </div>
    ),
  ],
  ['busy', () => <div className="c-row"><Pending /></div>],
];

for (const [key, Row] of rows) {
  const el = document.getElementById(`demo-${key}`);
  if (el) createRoot(el).render(<StrictMode><Row /></StrictMode>);
}
