// The page of the data table (SPEC §14.48): built by build-datatable-docs.mjs, checked by verify-datatable.mjs.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, DataTable, type DataTableColumn, type DataTableRow } from '../src/react';

const COLUMNS: DataTableColumn[] = [
  { key: 'title', header: 'Episodio', sortable: true },
  { key: 'series', header: 'Serie', sortable: true },
  { key: 'step', header: 'Paso actual' },
  { key: 'duration', header: 'Duración', sortable: true, align: 'end' },
  { key: 'cost', header: 'Coste', sortable: true, align: 'end' },
];
const EPISODES: [string, string, string, string, number | null, number][] = [
  ['e1', 'Ébano y miel', 'Cocina lenta', 'Guion', 42.5, 180],
  ['e2', 'Abril en la huerta', 'Cocina lenta', 'Voz', 61, 1240],
  ['e3', 'Zumo de granada', 'Recetas de 5 minutos', 'Montaje', null, 35],
  ['e4', 'Episodio 10', 'Recetas de 5 minutos', 'Guion', 30, 0],
  ['e5', 'Episodio 2', 'Ácido y dulce', 'Publicado', 58.2, 980],
  ['e6', 'Ñoquis de calabaza', 'Ácido y dulce', 'Voz', 45, 410],
];
const usd = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'USD' });
const rowOf = ([id, title, series, step, duration, cost]: (typeof EPISODES)[number]): DataTableRow => ({
  key: id,
  cells: {
    title: (
      <a className="fx-table__link" href={`#${id}`}>
        {title}
      </a>
    ),
    series,
    step,
    duration: duration === null ? '—' : `${duration.toLocaleString('es-ES')} s`,
    cost: usd(cost),
  },
  values: { title, series, duration, cost },
});

function Episodes() {
  const [rows, setRows] = useState(() => EPISODES.map(rowOf));
  return (
    <div className="e-stack">
      <DataTable
        caption={<span className="fx-visually-hidden">Episodios</span>}
        locale="es"
        columns={COLUMNS}
        rows={rows}
        sort={{ key: 'cost', dir: 'descending' }}
      />
      <div className="e-row">
        <Button id="add" onClick={() => setRows((r) => [...r, rowOf(['e7', 'Bizcocho', 'Cocina lenta', 'Guion', 20, 500])])}>
          Añadir un episodio desde fuera
        </Button>
      </div>
    </div>
  );
}

function Wide() {
  const columns: DataTableColumn[] = Array.from({ length: 12 }, (_, i) => ({ key: `c${i}`, header: `Columna ${i + 1}`, sortable: i === 0 }));
  const rows: DataTableRow[] = Array.from({ length: 3 }, (_, r) => ({ key: `r${r}`, cells: Object.fromEntries(columns.map((c) => [c.key, `Valor ${r + 1}`])), values: { c0: r } }));
  return <DataTable caption="Una tabla más ancha que su caja" columns={columns} rows={rows} />;
}

const mount = (id: string, node: React.ReactNode) => {
  const el = document.getElementById(id);
  if (el) createRoot(el).render(<StrictMode>{node}</StrictMode>);
};
mount('demo-episodes', <Episodes />);
mount('demo-wide', <Wide />);
