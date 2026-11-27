// The page of the combobox (SPEC §14.45): built by build-combobox-docs.mjs, checked by verify-combobox.mjs.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Combobox, Field, type ComboboxOption } from '../src/react';

const ICONS = ['mascota-logic', 'mascota-logic-correct', 'mascota-logic-shrug', 'mascota-logic-talk', 'mascota-spark', 'mascota-spark-ask', 'mascota-spark-point', 'mascota-spark-shock', 'barco', 'faro', 'Pirámide', 'reloj', 'mapa', 'brújula', 'castillo', 'cráneo', 'estatua', 'momia', 'llave', 'pergamino', 'telescopio', 'volcán'];
const OPTIONS: ComboboxOption[] = [
  { value: '', label: 'Sin icono', hint: 'el paso «Invitado» no podrá ejecutarse' },
  ...ICONS.map((k) => ({ value: k.toLowerCase(), label: k, disabled: k === 'faro' })),
];

const w = window as unknown as { sent: Record<string, [string, string][]>; changes: string[] };
w.sent = {};
w.changes = [];

function Icon() {
  const [value, setValue] = useState('barco');
  return (
    <form
      id="f-combo"
      onSubmit={(e) => {
        e.preventDefault();
        w.sent.icon = Array.from(new FormData(e.currentTarget).entries()).map(([k, v]) => [k, String(v)]);
      }}
    >
      <Field label="Icono del invitado" hint="Escribe para buscar">
        <Combobox
          id="combo"
          name="icon"
          options={OPTIONS}
          value={value}
          emptyLabel="Ningún icono se llama así"
          onChange={(v) => {
            w.changes.push(v);
            setValue(v);
          }}
        />
      </Field>
      <p>
        Valor: <span id="combo-value">{value}</span>
      </p>
      <Button type="submit" id="combo-send">
        Enviar
      </Button>
      <Button id="combo-set" onClick={() => setValue('volcán')}>
        Elegir volcán desde fuera
      </Button>
    </form>
  );
}

function Right() {
  return (
    <div style={{ inlineSize: '9rem', marginInlineStart: 'auto' }}>
      <Field label="Contra el borde">
        <Combobox id="combo-right" options={[{ value: 'a', label: 'Una opción bastante más larga que su campo' }, { value: 'b', label: 'Otra' }]} defaultValue="b" />
      </Field>
    </div>
  );
}

function Low() {
  return (
    <Field label="Abajo del todo">
      <Combobox id="combo-low" options={OPTIONS} defaultValue="" />
    </Field>
  );
}

const mount = (id: string, node: React.ReactNode) => {
  const el = document.getElementById(id);
  if (el) createRoot(el).render(<StrictMode>{node}</StrictMode>);
};
mount('demo-combo', <Icon />);
mount('demo-right', <Right />);
mount('demo-low', <Low />);
