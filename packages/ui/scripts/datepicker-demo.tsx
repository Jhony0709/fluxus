// The page of the date picker (SPEC §14.47): built by build-datepicker-docs.mjs, checked by verify-datepicker.mjs.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, DatePicker, Field } from '../src/react';

const w = window as unknown as { sent: Record<string, [string, string][]>; changes: string[]; setMarks: (m: string[]) => void };
w.sent = {};
w.changes = [];
const LABELS = { previous: 'Mes anterior', next: 'Mes siguiente', marked: 'con publicaciones previstas' };

function Day() {
  const [day, setDay] = useState('2026-11-23');
  const [marks, setMarks] = useState(['2026-11-25', '2026-12-02']);
  w.setMarks = setMarks;
  return (
    <form
      id="f-day"
      onSubmit={(e) => {
        e.preventDefault();
        w.sent.day = Array.from(new FormData(e.currentTarget).entries()).map(([k, v]) => [k, String(v)]);
      }}
    >
      <Field label="Día de publicación" hint="Del 10 de noviembre al 31 de enero">
        <DatePicker
          id="day"
          name="day"
          locale="es-ES"
          labels={LABELS}
          min="2026-11-10"
          max="2027-01-31"
          marks={marks}
          value={day}
          onChange={(v) => {
            w.changes.push(v);
            setDay(v);
          }}
        />
      </Field>
      <p>
        Valor: <span id="day-value">{day}</span>
      </p>
      <div className="e-row">
        <Button type="submit" id="day-send">
          Enviar
        </Button>
        <Button id="day-set" onClick={() => setDay('2026-12-25')}>
          Poner el 25 de diciembre desde fuera
        </Button>
        <Button id="day-march" onClick={() => setDay('2026-03-15')}>
          Poner el 15 de marzo
        </Button>
      </div>
    </form>
  );
}

function Week() {
  const [week, setWeek] = useState('2026-11-16');
  return (
    <Field label="Ir a la semana">
      <DatePicker id="week" mode="week" locale="es-ES" labels={LABELS} marks={['2026-11-18', '2026-12-07']} value={week} onChange={setWeek} />
    </Field>
  );
}

const mount = (id: string, node: React.ReactNode) => {
  const el = document.getElementById(id);
  if (el) createRoot(el).render(<StrictMode>{node}</StrictMode>);
};
mount('demo-day', <Day />);
mount('demo-week', <Week />);
