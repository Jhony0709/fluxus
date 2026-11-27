'use client';
import { useState } from 'react';
import { Cells, Cell, useCellLayout } from '@fluxus-ui/react/lazy';
import { usePress } from '@fluxus-ui/react/base';

/** Cells whose engine is not in the first load: it is fetched when the page mounts. */
export default function Perezoso() {
  const [split, setSplit] = useState(false);
  const [wide, setWide] = useState(false);
  const { ref, layoutTo } = useCellLayout<HTMLDivElement>();
  const press = usePress<HTMLButtonElement>();
  return (
    <main className="ui-page">
      <h1 className="ui-title">Perezoso</h1>
      <p className="ui-subtitle">
        <button id="split" ref={press} onClick={() => setSplit((v) => !v)}>Dividir</button>{' '}
        <button id="widen" onClick={() => void layoutTo(() => setWide((v) => !v))}>Ensanchar</button>
      </p>
      <Cells className="ui-stage" id="stage" budding={false}>
        <Cell id="a" className="ui-card" style={{ gridColumn: split ? 'span 6' : 'span 12' }}><h3>A</h3><p>Bloque A.</p></Cell>
        {split ? (<Cell id="b" from="a" className="ui-card" style={{ gridColumn: 'span 6' }}><h3>B</h3><p>Nace de A.</p></Cell>) : null}
      </Cells>
      <div className="ui-stage" id="manual" ref={ref} style={{ marginTop: 12 }}>
        <div data-fx-cell="m" className="ui-card" style={{ gridColumn: wide ? 'span 12' : 'span 4' }}><h3>M</h3><p data-wide={wide ? '' : undefined}>Bloque manual.</p></div>
      </div>
    </main>
  );
}
