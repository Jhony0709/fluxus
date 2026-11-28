// Every piece of @fluxus-ui/native, in three themes and both modes (SPEC §15.3 – §15.12).
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { ScrollView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as fluxIcons from '@fluxus-ui/icons';
import { arrowRight, bell, calendar, chat, check, chevron, menu, refresh, type IconDef } from '@fluxus-ui/icons';
import {
  Accordion,
  Appear,
  Avatar,
  Badge,
  BottomSheet,
  Bubble,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  Dialog,
  Divider,
  EmptyState,
  Link,
  ListItem,
  Menu,
  MenuItem,
  MenuSeparator,
  Message,
  Popover,
  Progress,
  RadioGroup,
  Row,
  SearchField,
  Select,
  Skeleton,
  Slider,
  Spinner,
  Stack,
  Switch,
  Tabs,
  Text,
  TextArea,
  TextField,
  ThemeProvider,
  ToastProvider,
  themes,
  setMotionScale,
  useTheme,
  useToast,
  type Mode,
  type ThemeTokens,
} from '@fluxus-ui/native';
import { Audio } from '@fluxus-ui/native/audio';
import { Swap } from '@fluxus-ui/native/blur';
import { enableHaptics } from '@fluxus-ui/native/haptics';
import { Icon, Success } from '@fluxus-ui/native/icon';
import { Screen } from '@fluxus-ui/native/screen';
import { theme as alba } from './themes/alba';

const THEMES: Record<string, ThemeTokens> = { alba, base: themes.base, oaf: themes.oaf };
const VIEWS = [
  { key: 'piezas', label: 'Piezas' },
  { key: 'lista', label: 'Lista' },
  { key: 'form', label: 'Campos' },
  { key: 'estados', label: 'Estados' },
  { key: 'capas', label: 'Capas' },
  { key: 'chat', label: 'Chat' },
  { key: 'movimiento', label: 'Movimiento' },
];
/** What a call to the server takes, here. */
const later = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

const COURSES = [
  { id: 'mat', title: 'Matemáticas', done: 3, total: 12 },
  { id: 'len', title: 'Lenguaje', done: 12, total: 12 },
  { id: 'cie', title: 'Ciencias', done: 0, total: 9 },
];

function Pieces() {
  const theme = useTheme();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(3);
  const [lessons, setLessons] = useState([1, 2]);
  const wrong = sent && !email.includes('@');
  const [range, setRange] = useState('hoy');
  return (
    <Stack gap="4">
      {/* «Semana» has to load: its tab waits, and the mark goes back if the app does not change it. */}
      <Tabs testID="range" label="Cuándo" items={[{ key: 'hoy', label: 'Hoy' }, { key: 'semana', label: 'Semana' }, { key: 'mes', label: 'Mes' }]} value={range} onChange={(key) => (key === 'semana' ? later(900).then(() => setRange(key)) : setRange(key))} />
      <Card>
        <Stack>
          <Text variant="title">Entrar</Text>
          <TextField label="Correo" hint="El de tu matrícula" error={wrong ? 'Escribe un correo con @' : undefined} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
          <TextField label="Contraseña" reveal={{ show: 'Ver', hide: 'Ocultar' }} />
          {/* The press returns a promise: the button waits for it, filling from where it was pressed. */}
          <Button
            testID="enter"
            variant="primary"
            onPress={() => {
              setSent(true);
              if (!email.includes('@')) return;
              return later(1500).then(() => toast({ title: 'Sesión iniciada', description: email, tone: 'success' }));
            }}
          >
            Entrar
          </Button>
        </Stack>
      </Card>

      <Card onPress={() => setDone((d) => (d >= 12 ? 0 : d + 3))} accessibilityLabel={`Matemáticas, ${done} de 12 lecciones. Pulsa para avanzar`}>
        <Stack gap="2">
          <Row justify="space-between">
            <Text variant="label">Matemáticas</Text>
            <Badge tone={done >= 12 ? 'success' : 'info'} look="dot">
              {done >= 12 ? 'Terminado' : 'En curso'}
            </Badge>
          </Row>
          <Progress label="Lecciones hechas" value={done} max={12} />
          <Text variant="caption" tone="muted">{`${done} de 12 lecciones. Pulsa la tarjeta para avanzar.`}</Text>
        </Stack>
      </Card>

      {/* Nothing jumps: a lesson comes rising, goes fading, and what is below glides to its place. */}
      <Row wrap>
        <Button testID="add" onPress={() => setLessons((l) => [...l, (l.at(-1) ?? 0) + 1])}>
          Añadir lección
        </Button>
        <Button testID="remove" variant="ghost" disabled={lessons.length === 0} onPress={() => setLessons((l) => l.slice(0, -1))}>
          Quitar la última
        </Button>
      </Row>
      {lessons.map((n) => (
        <Appear key={n} testID={`lesson-${n}`}>
          <Card>
            <Text variant="label">{`Lección ${n}`}</Text>
          </Card>
        </Appear>
      ))}

      <Appear testID="below" style={{ gap: theme.size['space.4'] }}>
        <Row wrap>
          {(['neutral', 'accent', 'success', 'warning', 'danger', 'info'] as const).map((tone) => (
            <Badge key={tone} tone={tone}>
              {tone}
            </Badge>
          ))}
        </Row>
        <Row wrap>
          <Button variant="primary">Primario</Button>
          <Button>Secundario</Button>
          <Button variant="ghost">Fantasma</Button>
          <Button variant="danger" onPress={() => toast({ title: 'No se pudo guardar', description: 'Revisa la conexión.', tone: 'danger' })}>
            Peligro
          </Button>
          <Button disabled>Desactivado</Button>
        </Row>
      </Appear>
    </Stack>
  );
}

function List() {
  const theme = useTheme();
  const toast = useToast();
  return (
    <Stack gap="4">
      <Row gap="3">
        <Avatar name="Ana María López" label="Ana María López" size="lg" />
        <Stack gap="1">
          <Text variant="title">Ana María López</Text>
          <Text tone="muted">Ciclo 5 · Jornada sabatina</Text>
        </Stack>
      </Row>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        {COURSES.map((c, i) => (
          <Stack key={c.id} gap="1">
            {i > 0 && <Divider />}
            <ListItem
              testID={`course-${c.id}`}
              title={c.title}
              description={`${c.done} de ${c.total} lecciones`}
              leading={<Icon icon={c.done >= c.total ? check : calendar} color={theme.color[c.done >= c.total ? 'state.success.text' : 'text.muted']} />}
              trailing={<Icon icon={arrowRight} size="sm" color={theme.color['text.muted']} />}
              onPress={() => later(1200).then(() => toast({ title: c.title, description: 'Aquí se abriría el curso.' }))}
            />
          </Stack>
        ))}
      </Card>
      <ListItem title="Notificaciones" description="Sin enlace: es solo una fila" leading={<Icon icon={bell} label="Avisos" />} trailing={<Badge tone="accent">2</Badge>} />
    </Stack>
  );
}

function Form() {
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [speed, setSpeed] = useState(1);
  return (
    <Stack gap="4">
      <SearchField label="Buscar lección" placeholder="Buscar lección" clearLabel="Borrar" onSearch={(text) => toast({ title: 'Buscando', description: text })} />
      {/* «Once» takes its time: its row waits, and the sheet closes when the app has it. */}
      <Select
        testID="grade"
        label="Grado"
        placeholder="Elige tu grado"
        hint="El que cursas este año."
        closeLabel="Cerrar"
        inset={insets.bottom}
        onChange={(value) => (value === '11' ? later(1200) : undefined)}
        options={[
          { value: '9', label: 'Noveno' },
          { value: '10', label: 'Décimo', description: 'Media, primer año' },
          { value: '11', label: 'Once', description: 'Media, segundo año' },
          { value: '12', label: 'Ciclo complementario', disabled: true },
        ]}
      />
      <Card>
        <Stack gap="1">
          <Text variant="label">¿Cuánto es 3/4 + 1/8?</Text>
          <RadioGroup
            testID="answer"
            label="Respuesta"
            options={[
              { value: 'a', label: '4/12' },
              { value: 'b', label: '7/8', hint: 'Pasa los cuartos a octavos' },
              { value: 'c', label: '1' },
            ]}
          />
        </Stack>
      </Card>
      <Card>
        <Stack gap="1">
          <Checkbox testID="rules" label="Acepto el reglamento" hint="Lo puedes leer en «Mi cuenta»" />
          <Checkbox label="Todas las materias" mixed />
          <Switch testID="remind" label="Recordatorios" hint="Un aviso el día antes de cada clase" defaultChecked />
        </Stack>
      </Card>
      <Card>
        <Stack gap="2">
          <Row justify="space-between">
            <Text variant="label">Velocidad del video</Text>
            <Text tone="muted">{`${speed.toLocaleString('es-CO')} ×`}</Text>
          </Row>
          <Slider testID="speed" label="Velocidad del video" min={0.5} max={2} step={0.25} value={speed} onChange={setSpeed} valueText={(v) => `${v.toLocaleString('es-CO')} por`} />
        </Stack>
      </Card>
      <TextArea label="Tu respuesta" hint="Explica cómo lo resolviste" />
    </Stack>
  );
}

function States() {
  const toast = useToast();
  // The tokens of the app, by name: only the theme of ALBA has them, and the others fall back.
  const theme = useTheme<typeof alba>();
  return (
    <Stack gap="4">
      <Message title="La pensión vence el viernes">Puedes pagarla desde «Mi cuenta».</Message>
      <Card testID="note" style={{ backgroundColor: theme.color['app.surface.note'] ?? theme.color['surface.sunken'], borderColor: theme.color['app.brand.yellow'] ?? theme.color['border.default'] }}>
        <Stack gap="2">
          <Text variant="label">Nota del docente</Text>
          <Text>Repasa las fracciones antes del sábado.</Text>
          <Row>
            <Badge>Bloqueada</Badge>
            <Text variant="caption" style={{ color: theme.color['app.status.locked'] ?? theme.color['text.muted'] }}>
              Se abre al terminar la lección 3
            </Text>
          </Row>
        </Stack>
      </Card>
      {/* It fails: what filled goes back to the finger, and the app says why. */}
      <Button
        testID="fails"
        onPress={() =>
          later(1200).then(() => {
            toast({ title: 'No se pudo guardar', description: 'Revisa la conexión.', tone: 'danger' });
            throw new Error('offline');
          })
        }
      >
        Guardar sin conexión
      </Button>
      <Message tone="danger" title="No se pudo guardar">
        Revisa la conexión y vuelve a intentarlo.
      </Message>
      <Card>
        <Stack>
          <Row gap="3">
            <Skeleton width={44} height={44} radius={22} />
            <Stack gap="2" style={{ flex: 1 }}>
              <Skeleton width="60%" />
              <Skeleton />
            </Stack>
          </Row>
          <Row>
            <Spinner label="Cargando lecciones" />
            <Text tone="muted">Cargando lecciones</Text>
          </Row>
        </Stack>
      </Card>
      <Card>
        <EmptyState title="Sin notificaciones" action={<Button>Actualizar</Button>}>
          Cuando haya algo nuevo, saldrá aquí.
        </EmptyState>
      </Card>
    </Stack>
  );
}

function Overlays() {
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [confirm, setConfirm] = useState(false);
  return (
    <Stack gap="4">
      <Card>
        <Stack>
          <Text variant="label">Hoja, diálogo y confirmación</Text>
          <Row wrap>
            <Button testID="open-sheet" onPress={() => setSheet(true)}>
              Filtrar
            </Button>
            <Button testID="open-dialog" onPress={() => setDialog(true)}>
              Aviso
            </Button>
            <Button testID="open-confirm" variant="danger" onPress={() => setConfirm(true)}>
              Borrar entrega
            </Button>
          </Row>
        </Stack>
      </Card>
      <Card>
        <Stack>
          <Text variant="label">Menú y Popover</Text>
          <Row justify="space-between">
            <Menu testID="menu" label="Acciones de la entrega" trigger={<Button testID="open-menu">Acciones</Button>}>
              <MenuItem label="Descargar" icon={<Icon icon={arrowRight} size="sm" />} onSelect={() => toast({ title: 'Descargando' })} />
              {/* It takes its time: the row waits, and the menu closes when it is done. */}
              <MenuItem label="Enviar al docente" onSelect={() => later(1200).then(() => toast({ title: 'Entrega enviada', tone: 'success' }))} />
              <MenuSeparator />
              <MenuItem label="Archivar" disabled />
            </Menu>
            <Popover testID="pop" label="Cómo se califica" placement="bottom-end" trigger={<Button testID="open-pop" variant="ghost">¿Cómo se califica?</Button>}>
              {(close) => (
                <Stack style={{ maxWidth: 240 }}>
                  <Text>La nota es el promedio de las entregas del ciclo.</Text>
                  <Button size="sm" onPress={close}>
                    Entendido
                  </Button>
                </Stack>
              )}
            </Popover>
          </Row>
        </Stack>
      </Card>
      <Card>
        <Accordion
          testID="faq"
          defaultOpen={['notas']}
          items={[
            { key: 'notas', title: '¿Cuándo salen las notas?', content: <Text tone="muted">Al cierre de cada ciclo, en «Mis notas».</Text> },
            { key: 'faltas', title: '¿Qué pasa si falto a una clase?', content: <Text tone="muted">Queda grabada: la ves cuando puedas y entregas la actividad antes del siguiente sábado.</Text> },
            { key: 'pagos', title: '¿Cómo pago la pensión?', content: <Text tone="muted">Desde «Mi cuenta», con PSE o tarjeta.</Text> },
          ]}
        />
      </Card>
      <Message title="Lo de abajo viaja con el acordeón">Abre y cierra una pregunta: este aviso no salta.</Message>
      <BottomSheet testID="sheet" open={sheet} onClose={() => setSheet(false)} title="Filtrar lecciones" closeLabel="Cerrar" inset={insets.bottom}>
        <Stack>
          <Checkbox label="Solo pendientes" defaultChecked />
          <Checkbox label="Con video" />
          <Button variant="primary" onPress={() => setSheet(false)}>
            Aplicar
          </Button>
        </Stack>
      </BottomSheet>
      <Dialog
        testID="dialog"
        open={dialog}
        onClose={() => setDialog(false)}
        title="Clase reprogramada"
        description="La clase del sábado pasa a las 10:00."
        actions={
          <Button variant="primary" onPress={() => setDialog(false)}>
            Entendido
          </Button>
        }
      />
      <ConfirmDialog
        testID="confirm"
        open={confirm}
        onClose={() => setConfirm(false)}
        title="¿Borrar la entrega?"
        description="No se puede deshacer."
        confirm="Borrar"
        cancel="Cancelar"
        confirmVariant="danger"
        onConfirm={() => later(1200).then(() => toast({ title: 'Entrega borrada', tone: 'success' }))}
      />
    </Stack>
  );
}

type Scroll = RefObject<ComponentRef<typeof ScrollView> | null>;

/** A thread: what arrives on one side and one's own on the other, a sound, and a link in a sentence. (SPEC §15.10) */
function Chat({ scroll }: { scroll: Scroll }) {
  const [sent, setSent] = useState<string[]>([]);
  const reply = (): void => {
    setSent((all) => [...all, `Respuesta ${all.length + 1}: allí estaré.`]);
    // The screen gives its ScrollView: the thread goes to its end once the new one is laid out.
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  };
  return (
    <Stack>
      <Bubble testID="in" side="start" author="Profesora Ana" meta="10:02">
        ¿Pudiste escuchar la explicación de la clase?
      </Bubble>
      <Bubble side="start" author="Profesora Ana" meta="10:02">
        <Audio testID="audio" source={require('./assets/tono.wav')} labels={{ play: 'Reproducir', pause: 'Pausar', position: 'Avance' }} />
      </Bubble>
      <Bubble testID="out" side="end" meta="10:05 · Leído">
        Sí, gracias. La repaso esta tarde.
      </Bubble>
      {sent.map((text) => (
        // The one that arrives comes rising: the bubble itself is a plain view.
        <Appear key={text}>
          <Bubble side="end">{text}</Bubble>
        </Appear>
      ))}
      <Text tone="muted">
        Las normas del chat están en el <Link inline href="https://example.org/reglamento">reglamento</Link> del colegio.
      </Text>
      <Row wrap>
        <Button testID="reply" variant="primary" onPress={reply}>
          Responder
        </Button>
        {/* What its press returns takes a while: the link waits for it, faded. */}
        <Link testID="web" onPress={() => later(1500)}>
          Hazlo en la web
        </Link>
      </Row>
    </Stack>
  );
}

const isIcon = (v: unknown): v is IconDef => typeof v === 'object' && v !== null && 'parts' in v;
const ICONS = Object.values(fluxIcons).filter(isIcon);
const statesOf = (def: IconDef) => ['rest', ...new Set(def.parts.flatMap((p) => Object.keys(p.on ?? {})))];

/** One icon: each press takes it to its next state. */
function IconTile({ def, progress }: { def: IconDef; progress: number }) {
  const states = statesOf(def);
  const [at, setAt] = useState(0);
  const state = states[at % states.length]!;
  return (
    <Stack gap="1" style={{ alignItems: 'center', width: 72 }}>
      <Button testID={`tile-${def.name}`} accessibilityLabel={`${def.name}, ${state}`} onPress={() => setAt((n) => n + 1)}>
        <Icon icon={def} state={state} progress={progress} size="lg" />
      </Button>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {def.name}
      </Text>
      <Text testID={`tile-${def.name}-state`} variant="caption" tone="muted" numberOfLines={1}>
        {state}
      </Text>
    </Stack>
  );
}

const STATUSES = ['sending', 'sent', 'read', 'failed'] as const;

/** The pieces that move: each with what makes it move. (SPEC §15.14) */
function Pieces2({ progress }: { progress: number }) {
  const toast = useToast();
  const [status, setStatus] = useState(0);
  const [again, setAgain] = useState(0);
  return (
    <Stack gap="4">
      <Text variant="title">Componentes</Text>
      <Row wrap>
        <Button testID="mv-save" feedback variant="primary" onPress={() => later(700)}>
          Guardar
        </Button>
        <Button testID="mv-fail" feedback onPress={() => later(500).then(() => Promise.reject(new Error('sin red')))}>
          Fallar
        </Button>
      </Row>
      <Checkbox testID="mv-check" label="Acepto las normas" />
      <Switch testID="mv-switch" label="Recordatorios" />
      <RadioGroup label="Jornada" defaultValue="sab" options={[{ value: 'sab', label: 'Sabatina' }, { value: 'noc', label: 'Nocturna' }]} />
      <Row wrap>
        <Button testID="mv-toast-ok" size="sm" onPress={() => toast({ title: 'Pago enviado', tone: 'success' })}>
          Aviso bien
        </Button>
        <Button testID="mv-toast-bad" size="sm" onPress={() => toast({ title: 'No se pudo enviar', tone: 'danger', duration: 4000 })}>
          Aviso mal
        </Button>
        <Button size="sm" onPress={() => toast({ title: 'Clase mañana a las 8' })}>
          Aviso info
        </Button>
      </Row>
      <Bubble testID="mv-bubble" side="end" status={STATUSES[status % STATUSES.length]} meta={`10:05 · ${['Enviando', 'Enviado', 'Leído', 'No se envió'][status % 4]}`}>
        Ya entregué la tarea.
      </Bubble>
      <Button testID="mv-status" size="sm" onPress={() => setStatus((n) => n + 1)}>
        Siguiente estado
      </Button>
      <Progress label="Avance" value={progress * 100} />
      <Row wrap>
        <Button testID="mv-again" size="sm" onPress={() => setAgain((n) => n + 1)}>
          Otra vez
        </Button>
      </Row>
      <EmptyState key={`empty-${again}`} testID="mv-empty" title="Sin mensajes" icon={<Icon icon={chat} size="lg" />}>
        Cuando un profesor te escriba, aparecerá aquí.
      </EmptyState>
      <Success key={`ok-${again}`} testID="mv-success" label="Tema completado" />
    </Stack>
  );
}

/** Every live icon, in a control that tells it its state, and slowed down if asked. (SPEC §15.12) */
function Motion() {
  const [slow, setSlow] = useState(false);
  const [progress, setProgress] = useState(0.5);
  const [open, setOpen] = useState(false);
  useEffect(() => () => setMotionScale(1), []);
  return (
    <Stack gap="4">
      <Switch
        testID="slow"
        label="Cámara lenta (×4)"
        checked={slow}
        onChange={(on) => {
          setSlow(on);
          setMotionScale(on ? 4 : 1);
        }}
      />
      <Text variant="label">Progreso de «upload»</Text>
      <Slider testID="progress" label="Progreso" min={0} max={1} step={0.05} value={progress} onChange={setProgress} valueText={(v) => `${Math.round(v * 100)} %`} />
      <Text variant="title">En un control</Text>
      <Text tone="muted">El icono toma el estado del botón: abierto se cierra, y pulsado da su gesto.</Text>
      <Row wrap>
        <Button testID="mv-open" aria-expanded={open} onPress={() => setOpen((o) => !o)}>
          <Icon icon={chevron} />
          <Text variant="label">{open ? 'Cerrar' : 'Abrir'}</Text>
        </Button>
        <Menu trigger={<Button testID="mv-trigger" accessibilityLabel="Menú"><Icon icon={menu} /></Button>} label="Acciones">
          <MenuItem label="Recargar" icon={<Icon icon={refresh} />} />
          <MenuItem label="Siguiente" icon={<Icon icon={arrowRight} />} />
        </Menu>
        <Button testID="mv-refresh" onPress={() => later(600)}>
          <Icon icon={refresh} />
          <Text variant="label">Actualizar</Text>
        </Button>
      </Row>
      <Pieces2 progress={progress} />
      <Text variant="title">Todos</Text>
      <Text tone="muted">Cada pulsación lleva el icono a su siguiente estado.</Text>
      <Row wrap gap="2">
        {ICONS.map((def) => (
          <IconTile key={def.name} def={def} progress={progress} />
        ))}
      </Row>
    </Stack>
  );
}

function Demo({ name, setName, mode, setMode }: { name: string; setName: (n: string) => void; mode: Mode | undefined; setMode: (m: Mode | undefined) => void }) {
  const theme = useTheme();
  const [view, setView] = useState('piezas');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  return (
    <Screen scroll scrollRef={scroll} scrollProps={{ testID: 'page' }}>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
      <Text variant="heading">Fluxus Native</Text>
      <Text tone="muted">Cambia el tema y el modo, y sube el tamaño de letra del sistema.</Text>
      <Row wrap>
        {Object.keys(THEMES).map((n) => (
          <Button key={n} size="sm" variant={n === name ? 'primary' : 'secondary'} aria-selected={n === name} onPress={() => setName(n)}>
            {n}
          </Button>
        ))}
        {([undefined, 'light', 'dark'] as const).map((m) => (
          <Button key={m ?? 'system'} size="sm" variant={m === mode ? 'primary' : 'ghost'} aria-selected={m === mode} onPress={() => setMode(m)}>
            {m ?? 'sistema'}
          </Button>
        ))}
      </Row>
      {/* «Lista» has to load: its row waits, and what is shown gives way to it when it comes. */}
      <Select testID="views" label="Qué ver" options={VIEWS.map((v) => ({ value: v.key, label: v.label }))} value={view} onChange={(key) => (key === 'lista' ? later(900).then(() => setView(key)) : setView(key))} closeLabel="Cerrar" />
      <Swap testID="view" id={view}>
        {view === 'piezas' ? <Pieces /> : view === 'lista' ? <List /> : view === 'form' ? <Form /> : view === 'estados' ? <States /> : view === 'capas' ? <Overlays /> : view === 'chat' ? <Chat scroll={scroll} /> : <Motion />}
      </Swap>
    </Screen>
  );
}

export default function App() {
  const [name, setName] = useState('alba');
  // Once, at the root: the pieces of Fluxus are felt from here on.
  useEffect(() => enableHaptics(), []);
  const [mode, setMode] = useState<Mode | undefined>(undefined);
  return (
    <SafeAreaProvider>
      <ThemeProvider theme={THEMES[name]} mode={mode}>
        <ToastProvider dismissLabel="Cerrar">
          <Demo name={name} setName={setName} mode={mode} setMode={setMode} />
        </ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
