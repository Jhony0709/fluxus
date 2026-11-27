// The page docs/essentials.html, in React (production) and StrictMode: what verify-essentials.mjs checks.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Counter } from '@fluxus-ui/react/base';
import { Button, Field, FileDrop, RadioGroup, Steps, type Step } from '../src/react';
import { Avatar, DescriptionList, Message, Stat, Tag } from '../src/markup';

const swatch = (hue: number) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect width="160" height="90" fill="hsl(${hue} 60% 55%)"/><circle cx="120" cy="30" r="14" fill="white" opacity=".7"/></svg>`)}`;
const sent: Record<string, unknown> = {};
Object.assign(window, { sent });
const capture = (key: string) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const data = new FormData(e.currentTarget);
  sent[key] = Array.from(data.entries()).map(([k, v]) => [k, typeof v === 'string' ? v : `${v.name}:${v.size}`]);
};

function Radios() {
  const [value, setValue] = useState('serie');
  return (
    <form id="f-radio" onSubmit={capture('radio')}>
      <Field label="Tema" group hint="De dónde sale el tema del episodio">
        <RadioGroup
          name="tema"
          value={value}
          onChange={setValue}
          options={[
            { value: 'serie', label: 'De la lista de la serie', hint: 'El siguiente sin usar' },
            { value: 'agenda', label: 'De la agenda' },
            { value: 'otro', label: 'Otro tema' },
            { value: 'nada', label: 'Sin tema', disabled: true },
          ]}
        />
      </Field>
      <p id="radio-value">{value}</p>
      <Button type="submit" id="radio-send">Enviar</Button>
    </form>
  );
}

function Cards() {
  return (
    <form id="f-cards" onSubmit={capture('cards')}>
      <Field label="Variante" group>
        <RadioGroup
          name="variante"
          look="cards"
          defaultValue="b"
          options={['a', 'b', 'c'].map((v, i) => ({ value: v, label: <img src={swatch(30 + i * 110)} alt={`Variante ${i + 1}`} /> }))}
        />
      </Field>
      <Button type="submit" id="cards-send">Enviar</Button>
    </form>
  );
}

function Drop() {
  const [names, setNames] = useState<string[]>([]);
  return (
    <form id="f-file" onSubmit={capture('file')}>
      <Field label="Imagen de referencia">
        <FileDrop name="file" accept="image/png,image/jpeg,image/webp" label="Suelta una imagen o pulsa para elegirla" hint="PNG, JPEG o WebP, hasta 15 MB" refusedLabel="No se admite:" onFiles={(f) => setNames(f.map((x) => x.name))} />
      </Field>
      <p id="file-names">{names.join(',')}</p>
      <Button type="submit" id="file-send">Enviar</Button>
    </form>
  );
}

const mount = (id: string, node: React.ReactNode) => {
  const el = document.getElementById(id);
  if (el) createRoot(el).render(<StrictMode>{node}</StrictMode>);
};
mount('demo-radios', <Radios />);
mount('demo-cards', <Cards />);
mount('demo-file', <Drop />);
mount(
  'demo-messages',
  <div className="e-stack">
    <Message id="m-neutral">La agenda se genera los domingos a las 20:00.</Message>
    <Message id="m-info" tone="info">Generando la agenda… suele tardar entre uno y tres minutos.</Message>
    <Message id="m-success" tone="success" title="Publicado">El episodio ya está en Instagram.</Message>
    <Message id="m-warning" tone="warning" title="Falta el guion" action={<Button size="sm">Abrir</Button>}>Este paso necesita el guion aprobado.</Message>
    <Message id="m-danger" tone="danger">No se pudo guardar: la clave ya existe.</Message>
    <Message id="m-mono" tone="danger" title="Anthropic 401" mono>{JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key '.repeat(8) }, request_id: 'req_011CQ8h3bE7k2tXc9fZ' })}</Message>
    <Message id="m-quiet" tone="info" live={false}>Sin anuncio.</Message>
  </div>,
);
mount(
  'demo-avatars',
  <div className="e-row">
    <Avatar name="Jhonny" size="sm" />
    <Avatar name="Jhonny" />
    <Avatar name="Jhonny" size="lg" />
    <Avatar name="Ana María López" label="Ana María López" />
    <Avatar name="OAF" />
    <Avatar name="Élodie" />
    <Avatar name="Con foto" src={swatch(200)} label="Con foto" />
  </div>,
);

function Tags() {
  const [text, setText] = useState('Hola ');
  return (
    <div className="e-stack">
      <div className="e-row">
        <Tag id="t-plain">Borrador</Tag>
        <Tag id="t-code" as="code" tone="accent" mono>ref.brief-guion</Tag>
        <Tag id="t-button" as="button" tone="accent" mono onClick={() => setText((t) => t + '{{ serie.nombre }} ')}>
          serie.nombre
        </Tag>
      </div>
      <p>
        Prompt: <span id="t-text">{text}</span> con <Tag id="t-mark" as="mark" tone="accent" mono>{'{{ episodio.tema }}'}</Tag> dentro del texto.
      </p>
    </div>
  );
}
mount('demo-tags', <Tags />);
mount(
  'demo-dl',
  <div className="e-stack">
    <DescriptionList
      id="dl-columns"
      items={[
        { term: 'Duración', value: '58,4 s' },
        false,
        { term: 'Guion', value: '14 líneas · 162 palabras' },
        null,
        { term: 'Coste', value: '2,46 US$' },
      ]}
    />
    <div style={{ inlineSize: '12rem' }}>
      <DescriptionList id="dl-stacked" layout="stacked" items={[{ term: 'Ángulo', value: 'El barco que apareció sin nadie a bordo.' }, { term: 'Llamada', value: 'Síguenos' }]} />
    </div>
  </div>,
);
function Stats() {
  const [n, setN] = useState(2);
  return (
    <div className="e-row">
      <Stat id="s-review" label="Esperan revisión" value={<Counter value={n} />} tone={n > 0 ? 'accent' : 'neutral'} />
      <Stat id="s-plain" label="Publicados en 7 días" value={3} hint="2 más que la semana pasada" />
      <Button id="s-more" size="sm" onClick={() => setN((v) => v + 1)}>
        Uno más
      </Button>
    </div>
  );
}
mount('demo-stats', <Stats />);
const STEPS: Step[] = [
  { key: 'tema', label: 'Elegir tema', meta: 'Una persona' },
  { key: 'guion', label: 'Investigación y guion', meta: 'Claude' },
  { key: 'escenas', label: 'Descripción de las escenas', meta: 'Claude' },
  { key: 'voz', label: 'Voz', meta: 'ElevenLabs' },
];
function StepsDemo() {
  const [at, setAt] = useState(1);
  const [failed, setFailed] = useState(false);
  const items = STEPS.map((s, i): Step => ({ ...s, state: i < at ? 'done' : i === at && failed ? 'error' : 'todo', aside: i === at ? <span className="e-aside">en curso</span> : undefined }));
  return (
    <div className="e-stack" style={{ maxInlineSize: '24rem' }}>
      <Steps label="Pasos del episodio" items={items} current={STEPS[at]?.key} />
      <div className="e-row">
        <Button id="steps-next" size="sm" onClick={() => { setFailed(false); setAt((v) => Math.min(STEPS.length - 1, v + 1)); }}>
          Siguiente
        </Button>
        <Button id="steps-fail" size="sm" onClick={() => setFailed(true)}>
          Falla
        </Button>
      </div>
    </div>
  );
}
mount('demo-steps', <StepsDemo />);
