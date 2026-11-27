// The page of the slider (SPEC §14.46): built by build-slider-docs.mjs, checked by verify-slider.mjs.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Field, Slider } from '../src/react';

const w = window as unknown as { sent: Record<string, [string, string][]>; changes: number[] };
w.sent = {};
w.changes = [];

function Tempo() {
  const [tempo, setTempo] = useState(1.3);
  return (
    <form
      id="f-slider"
      onSubmit={(e) => {
        e.preventDefault();
        w.sent.tempo = Array.from(new FormData(e.currentTarget).entries()).map(([k, v]) => [k, String(v)]);
      }}
    >
      <Field label="Velocidad" hint="De 0,5× a 2×">
        <Slider
          id="tempo"
          name="tempo"
          min={0.5}
          max={2}
          step={0.05}
          value={tempo}
          format={(v) => `${v.toFixed(2).replace('.', ',')}×`}
          onChange={(v) => {
            w.changes.push(v);
            setTempo(v);
          }}
        />
      </Field>
      <p>
        Valor: <span id="tempo-value">{tempo}</span>
      </p>
      <div className="e-row">
        <Button type="submit" id="tempo-send">
          Enviar
        </Button>
        <Button id="tempo-set" onClick={() => setTempo(0.5)}>
          Poner 0,5× desde fuera
        </Button>
      </div>
    </form>
  );
}

function Others() {
  return (
    <div className="e-stack">
      <Field label="CRF">
        <Slider id="crf" size="sm" min={0} max={51} defaultValue={18} />
      </Field>
      <Field label="Variantes por imagen" disabled>
        <Slider id="n" min={1} max={4} defaultValue={2} />
      </Field>
    </div>
  );
}

const mount = (id: string, node: React.ReactNode) => {
  const el = document.getElementById(id);
  if (el) createRoot(el).render(<StrictMode>{node}</StrictMode>);
};
mount('demo-tempo', <Tempo />);
mount('demo-others', <Others />);
