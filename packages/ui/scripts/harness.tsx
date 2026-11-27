// Test only (verify-layout.mjs, verify-nav.mjs): an application shell in React, in StrictMode.
import { forwardRef, StrictMode, useEffect, useRef, useState, type ComponentPropsWithoutRef, type RefObject } from 'react';
import { createRoot } from 'react-dom/client';
import { Cell } from '@fluxus-ui/react/markup';
import { Swap, useMenu, useTooltip } from '@fluxus-ui/react/base';
import { AppShell, Button, Checkbox, DataList, Dialog, Disclosure, Field, LinkCard, ListDetail, MorphPanel, Segmented, ThreePanel, ToastProvider, useToast, Menu, MenuItem, MenuSeparator, Tooltip, Grid, IconButton, Input, LayoutProvider, Nav, NavCollapseButton, Progress, Select, Switch, Tabs, Textarea, useLayout, type FieldMessage } from '../src/react';
import { Badge, Breadcrumbs, Card, createIcons, DataRow, EmptyState, NavItem, Spinner } from '../src/markup';
import type { LayoutConfig } from '../src/layout/config';

// Built once, as what a server component hands over: the same element on every render.
const content = (
  <Grid id="grid">
    {[1, 2, 3, 4, 5, 6, 7].map((i) => (
      <Cell key={i} id={`c${i}`} className="card">
        Tarjeta {i}
      </Cell>
    ))}
  </Grid>
);

function Remote({ screen }: { screen?: string }) {
  const layout = useLayout(screen);
  useEffect(() => {
    Object.assign(window, { setLayout: layout.setLayout, layoutSettings: layout.settings });
  });
  return null;
}

export function mount(el: HTMLElement, initial: unknown, screen?: string): LayoutConfig[] {
  const saved: LayoutConfig[] = [];
  createRoot(el).render(
    <StrictMode>
      <LayoutProvider initial={initial} onChange={(config) => saved.push(config)}>
        <Remote screen={screen} />
        <AppShell id="shell" screen={screen} nav={<div className="nav">Navegación</div>} header={<div className="head">Cabecera</div>}>
          {content}
        </AppShell>
      </LayoutProvider>
    </StrictMode>,
  );
  return saved;
}

/* ---- verify-nav.mjs: the navigation, tabs and breadcrumbs ---- */

const ICON = (
  <svg viewBox="0 0 20 20">
    <rect x="3" y="3" width="14" height="14" rx="4" fill="currentColor" />
  </svg>
);
// Stands for the link of a router: a component, not a tag.
const RouterLink = forwardRef<HTMLAnchorElement, ComponentPropsWithoutRef<'a'>>((props, ref) => <a data-router="" ref={ref} {...props} />);
const PLACES = [
  ['bandeja', 'Bandeja'],
  ['episodios', 'Episodios'],
  ['agenda', 'Agenda'],
  ['kit', 'Kit'],
] as const;
const lines = (n: number) => Array.from({ length: n }, (_, i) => <p key={i}>Línea {i + 1}</p>);

// A menu inside the bar, as the brand switcher of an application: the bar clips, the menu must not be cut.
function BrandMenu() {
  const { triggerRef, panelRef } = useMenu();
  return (
    <>
      <button ref={triggerRef as RefObject<HTMLButtonElement>} type="button" id="brand" className="fx-nav-item">
        <span className="fx-nav-item__icon" aria-hidden="true">
          {ICON}
        </span>
        <span className="fx-nav-item__label">Marca</span>
      </button>
      <div ref={panelRef as RefObject<HTMLDivElement>} id="brands" className="brands" role="menu" hidden>
        <button type="button" role="menuitem">
          OAF
        </button>
        <button type="button" role="menuitem">
          Otra marca
        </button>
      </div>
    </>
  );
}

function NavApp({ changes }: { changes: string[] }) {
  const [at, setAt] = useState('episodios');
  const [tab, setTab] = useState('uno');
  return (
    <AppShell
      id="shell"
      skip="Saltar al contenido"
      nav={
        <Nav label="Principal" start={<BrandMenu />} end={<NavCollapseButton>Menú</NavCollapseButton>}>
          {PLACES.map(([id, text], i) => (
            <NavItem
              key={id}
              as={i === 0 ? RouterLink : 'a'}
              href={`#${id}`}
              icon={ICON}
              current={id === at}
              onClick={(event) => {
                event.preventDefault();
                setAt(id);
              }}
            >
              {text}
            </NavItem>
          ))}
        </Nav>
      }
      header={<Breadcrumbs label="Ruta" link={RouterLink} items={[{ label: 'Inicio', href: '#inicio' }, { label: 'Episodios', href: '#episodios' }, { label: 'Piloto' }]} />}
    >
      <Tabs
        id="free"
        label="Libres"
        onChange={(id) => changes.push(`free:${id}`)}
        items={[
          { id: 'a', label: 'Corta', content: lines(1) },
          { id: 'b', label: 'Larga', content: lines(6) },
          { id: 'c', label: 'Apagada', content: lines(1), disabled: true },
          { id: 'd', label: 'Media', content: lines(3) },
        ]}
      />
      <Tabs
        id="held"
        label="Controladas"
        value={tab}
        onChange={(id) => {
          changes.push(`held:${id}`);
          setTab(id);
        }}
        items={[
          { id: 'uno', label: 'Uno', content: lines(1) },
          { id: 'dos', label: 'Dos', content: lines(2) },
        ]}
      />
      <p id="after">Debajo</p>
    </AppShell>
  );
}

export function mountNav(el: HTMLElement, initial: unknown): { saved: LayoutConfig[]; changes: string[] } {
  const saved: LayoutConfig[] = [];
  const changes: string[] = [];
  createRoot(el).render(
    <StrictMode>
      <LayoutProvider initial={initial} onChange={(config) => saved.push(config)}>
        <Remote />
        <NavApp changes={changes} />
      </LayoutProvider>
    </StrictMode>,
  );
  return { saved, changes };
}

/* ---- verify-atoms.mjs: buttons, badge, progress ---- */

const NamedIcon = createIcons({ dot: <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6" fill="currentColor" /></svg> });

function AtomsApp({ log }: { log: string[] }) {
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState(20);
  const [badge, setBadge] = useState('En cola');
  useEffect(() => {
    Object.assign(window, { setBusy, setValue, setBadge });
  });
  return (
    <div style={{ display: 'grid', gap: 16, justifyItems: 'start', padding: 24 }}>
      <Button id="r-save" variant="primary" loading={busy} onClick={() => log.push('save')}>
        Guardar
      </Button>
      <Button id="r-link" as="a" href="#x">
        Enlace
      </Button>
      <IconButton id="r-icon" label="Ajustes">
        {ICON}
      </IconButton>
      <Badge id="r-badge" tone="info" dot>
        <Swap>{badge}</Swap>
      </Badge>
      <div style={{ inlineSize: 300 }}>
        <Progress id="r-progress" label="Pasos" value={value} />
      </div>
      <Spinner id="r-spinner" label="Cargando" />
      <NamedIcon id="r-named" name="dot" label="Punto" />
    </div>
  );
}

export function mountAtoms(el: HTMLElement): string[] {
  const log: string[] = [];
  createRoot(el).render(
    <StrictMode>
      <AtomsApp log={log} />
    </StrictMode>,
  );
  return log;
}

/* ---- verify-forms.mjs: fields wired by React ---- */

function FormsApp({ log }: { log: string[] }) {
  const [messages, setMessages] = useState<FieldMessage[]>([]);
  const [checked, setChecked] = useState(false);
  const [on, setOn] = useState(false);
  const prompt = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    Object.assign(window, { setMessages, setChecked, setOn });
    log.push(`ref:${prompt.current?.tagName}`);
  }, [log]);
  return (
    <form id="r-form" style={{ display: 'grid', gap: 16, inlineSize: 420, padding: 24 }} onSubmit={(e) => e.preventDefault()}>
      <Field label="Nombre" hint="Lo ve quien revisa" messages={messages} required>
        <Input id="r-name" defaultValue="Guion" />
      </Field>
      <p id="r-below">Debajo del campo</p>
      <Field label="Prompt">
        <Textarea id="r-prompt" ref={prompt} mono rows={3} defaultValue="{{ entry.title }}" />
      </Field>
      <Field label="Modelo" error="Elige un modelo disponible">
        <Select id="r-model" defaultValue="b" onChange={(e) => log.push(`model:${e.target.value}`)}>
          <option value="a">A</option>
          <option value="b">B</option>
        </Select>
      </Field>
      <Checkbox id="r-cb" checked={checked} onChange={(e) => { log.push(`cb:${e.target.checked}`); setChecked(e.target.checked); }}>
        Búsqueda web
      </Checkbox>
      <Checkbox id="r-free" name="free" defaultChecked>
        Libre
      </Checkbox>
      <Checkbox id="r-mixed" indeterminate aria-label="Algunas" />
      <Field label="Pasos" group hint="De los que depende">
        <Checkbox id="r-dep-1">Escenas</Checkbox>
        <Checkbox id="r-dep-2">Voz</Checkbox>
      </Field>
      <Field label="Publicar al terminar">
        <Switch id="r-sw" checked={on} onChange={(next) => { log.push(`sw:${next}`); setOn(next); }} />
      </Field>
      <Switch id="r-sw-free" name="publish" value="yes">
        Normalización
      </Switch>
    </form>
  );
}

export function mountForms(el: HTMLElement): string[] {
  const log: string[] = [];
  createRoot(el).render(
    <StrictMode>
      <FormsApp log={log} />
    </StrictMode>,
  );
  return log;
}

/* ---- verify-tooltip.mjs: useTooltip in StrictMode ---- */

function TooltipApp({ log }: { log: string[] }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    Object.assign(window, { setShown });
  });
  return <div style={{ padding: 200 }}>{shown && <Tipped log={log} />}</div>;
}

function Tipped({ log }: { log: string[] }) {
  const { triggerRef, tipRef } = useTooltip<HTMLButtonElement, HTMLDivElement>({ onOpenChange: (open) => log.push(`open:${open}`) });
  return (
    <>
      <button id="r-tip-trigger" ref={triggerRef} aria-label="Duplicar">
        D
      </button>
      <div id="r-tip" ref={tipRef} style={{ inlineSize: 160 }}>
        Duplica el episodio
      </div>
    </>
  );
}

export function mountTooltip(el: HTMLElement): string[] {
  const log: string[] = [];
  createRoot(el).render(
    <StrictMode>
      <TooltipApp log={log} />
    </StrictMode>,
  );
  return log;
}

/* ---- verify-overlays.mjs: tooltip, menu, dialog, disclosure in React ---- */

function OverlaysApp({ log }: { log: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ display: 'grid', gap: 16, justifyItems: 'start', padding: 120, inlineSize: 600 }}>
      <Tooltip content="Duplica el episodio" id="r-tip">
        <IconButton id="r-tip-trigger" label="Duplicar">
          {ICON}
        </IconButton>
      </Tooltip>
      <Menu trigger={<Button id="r-menu-trigger">Opciones</Button>} label="Opciones" onOpenChange={(o) => log.push(`menu:${o}`)}>
        <MenuItem id="r-dup" onSelect={() => log.push('dup')}>
          Duplicar
        </MenuItem>
        <Menu trigger={<MenuItem id="r-move">Mover a…</MenuItem>} label="Mover a" placement="right-start">
          <MenuItem id="r-sub" onSelect={() => log.push('sub')}>
            Misterios
          </MenuItem>
        </Menu>
        <MenuSeparator />
        <MenuItem id="r-off" disabled onSelect={() => log.push('off')}>
          Eliminar
        </MenuItem>
      </Menu>
      <Dialog
        trigger={<Button id="r-dlg-trigger">Archivar…</Button>}
        title="¿Archivar?"
        actions={
          <Button id="r-dlg-close" data-fx-close="">
            Cancelar
          </Button>
        }
        onOpenChange={(o) => log.push(`dialog:${o}`)}
      >
        Se recupera desde el archivo.
      </Dialog>
      <Disclosure summary="Libre" className="r-free">
        <p style={{ margin: 0, blockSize: 80 }}>Contenido</p>
      </Disclosure>
      <Disclosure summary="Controlado" className="r-ctl" open={open} onOpenChange={(o) => { log.push(`dis:${o}`); setOpen(o); }}>
        <p style={{ margin: 0, blockSize: 60 }}>Contenido</p>
      </Disclosure>
      <p id="r-below">Debajo</p>
    </div>
  );
}

export function mountOverlays(el: HTMLElement): string[] {
  const log: string[] = [];
  createRoot(el).render(
    <StrictMode>
      <OverlaysApp log={log} />
    </StrictMode>,
  );
  return log;
}

/* ---- verify-content.mjs: cards, link cards and data lists ---- */

const TITLES: Record<string, string> = { a: 'Agujeros negros', b: 'El cielo azul', c: 'Aviones', d: 'La sal del mar' };

function ContentApp({ log }: { log: string[] }) {
  const [waiting, setWaiting] = useState(['a', 'b', 'c']);
  const [done, setDone] = useState<string[]>([]);
  const approve = (id: string) => {
    log.push(`approve:${id}`);
    setWaiting((w) => w.filter((x) => x !== id));
    setDone((d) => [id, ...d]);
  };
  return (
    <div style={{ display: 'grid', gap: 16, padding: 24, gridTemplateColumns: '1fr 1fr', alignItems: 'start' }}>
      <Cell as={LinkCard} id="r-card" href="/serie" className="r-card" onClick={(e: { preventDefault(): void }) => { e.preventDefault(); log.push('card'); }}>
        Serie
      </Cell>
      <LinkCard as={RouterLink} href="/otra" current id="r-router-card">
        Otra
      </LinkCard>
      <DataList label="Esperan" id="r-waiting" empty={<EmptyState title="Nada te espera" titleAs="p" />}>
        {waiting.map((id) => (
          <DataRow key={id} id={`r-${id}`} title={TITLES[id]} href={`/ep/${id}`} as={RouterLink} meta="Revisar" actions={<button type="button" id={`r-approve-${id}`} onClick={() => approve(id)}>Aprobar</button>} />
        ))}
      </DataList>
      <DataList label="Listos" id="r-done" empty={<EmptyState title="Nada listo" titleAs="p" />}>
        {done.map((id) => (
          <DataRow key={id} id={`r-${id}`} title={TITLES[id]} href={`/ep/${id}`} meta="Listo" />
        ))}
      </DataList>
      <Card id="r-plain">Una tarjeta</Card>
    </div>
  );
}

export function mountContent(el: HTMLElement): string[] {
  const log: string[] = [];
  createRoot(el).render(
    <StrictMode>
      <ContentApp log={log} />
    </StrictMode>,
  );
  return log;
}

/* ---- verify-templates.mjs: toasts, list and detail, three panels ---- */

function Toaster({ log }: { log: string[] }) {
  const toast = useToast();
  return (
    <button type="button" id="r-toast" onClick={() => log.push(toast.show({ title: 'Guardado', tone: 'success', duration: 0 }))}>
      Avisar
    </button>
  );
}

function TemplatesApp({ log }: { log: string[] }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [tab, setTab] = useState('guion');
  return (
    <ToastProvider label="Avisos" closeLabel="Cerrar">
      <Toaster log={log} />
      <button type="button" id="r-tab" onClick={() => setTab('voz')}>Voz</button>
      <ListDetail
        label="Referencia"
        from={chosen ?? undefined}
        version={chosen ?? undefined}
        detail={chosen ? <div className="r-detail" style={{ padding: 16, border: '1px solid' }}>Detalle de {chosen}</div> : undefined}
        list={
          <DataList label="Referencias" id="r-list">
            {['r-1', 'r-2', 'r-3'].map((id) => (
              <DataRow key={id} id={id} title={`Fila ${id}`} actions={<button type="button" id={`r-pick-${id}`} onClick={() => { log.push(`pick:${id}`); setChosen(id); }}>Abrir</button>} />
            ))}
          </DataList>
        }
      />
      <ThreePanel id="r-three" header={<h3>Cabecera</h3>} start={<p>Pasos</p>} end={<p>Propiedades</p>} startLabel="Pasos" endLabel="Propiedades" version={tab}>
        <p className="r-work">Trabajo: {tab}</p>
      </ThreePanel>
    </ToastProvider>
  );
}

export function mountTemplates(el: HTMLElement): string[] {
  const log: string[] = [];
  createRoot(el).render(
    <StrictMode>
      <TemplatesApp log={log} />
    </StrictMode>,
  );
  return log;
}

/* ---- verify-content.mjs: segmented and the morph panel ---- */

function ViewsApp({ log }: { log: string[] }) {
  const [at, setAt] = useState('a');
  const [view, setView] = useState<'one' | 'two'>('one');
  return (
    <div style={{ padding: 24, display: 'grid', gap: 16 }}>
      <Segmented
        id="r-seg"
        label="Filtro"
        link={RouterLink}
        data-fx-cell="r-seg-cell"
        items={['a', 'b', 'c'].map((k) => ({ href: `#${k}`, label: `Opción ${k}`, current: at === k, count: k === 'b' ? 4 : undefined }))}
      />
      <button type="button" id="r-seg-c" onClick={() => setAt('c')}>c</button>
      <MorphPanel<'one' | 'two'>
        id="r-free"
        initial="one"
        render={(v, go) => (v === 'one' ? <button type="button" id="r-free-go" onClick={() => go('two')}>Uno</button> : <div style={{ blockSize: 120 }}>Dos</div>)}
      />
      <MorphPanel<'one' | 'two'>
        as="section"
        id="r-ctl"
        view={view}
        onViewChange={(v) => { log.push(`view:${v}`); setView(v); }}
        render={(v, go) => (v === 'one' ? <button type="button" id="r-ctl-go" onClick={() => go('two')}>Uno</button> : <div style={{ blockSize: 80 }}>Dos</div>)}
      />
      <p id="r-views-below">Debajo</p>
    </div>
  );
}

export function mountViews(el: HTMLElement): string[] {
  const log: string[] = [];
  createRoot(el).render(
    <StrictMode>
      <ViewsApp log={log} />
    </StrictMode>,
  );
  return log;
}
