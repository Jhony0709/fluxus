import { Cells } from '@fluxus-ui/react';
import { Cell, Part } from '@fluxus-ui/react/markup';
import { StageLink } from '@/components/StageLink';
import { EPISODES } from '@/lib';

// SPEC §13: the list and each column are regions; a row is the same cell in all of them and in the ficha.
const LANES = [
  { id: 'col-a', eps: EPISODES.slice(0, 2) },
  { id: 'col-b', eps: EPISODES.slice(2, 4) },
  { id: 'col-c', eps: EPISODES.slice(4) },
];

function Row({ ep }: { ep: (typeof EPISODES)[number] }) {
  return (
    <Cell id={ep.id} className="ui-row">
      <Part id="title" as="h3">{ep.title}</Part>
      <StageLink id={`open-${ep.id}`} href={`/lab/pantallas/${ep.id}`}>Abrir</StageLink>
    </Cell>
  );
}

export function Regions({ board }: { board: boolean }) {
  return (
    <>
      <Cell id="titulo" style={{ gridColumn: 'span 12' }}>
        <h1 className="ui-title">Regiones</h1>
        <p className="ui-subtitle">
          <StageLink id="toggle" href={board ? '/lab/pantallas/regiones' : '/lab/pantallas/regiones/tablero'}>
            {board ? 'Lista' : 'Tablero'}
          </StageLink>
        </p>
      </Cell>
      {board ? (
        LANES.map((lane) => (
          <Cell key={lane.id} id={lane.id} className="ui-card ui-lane" style={{ gridColumn: 'span 4' }}>
            <Cells className="ui-region" budding={false}>
              {lane.eps.map((ep) => <Row key={ep.id} ep={ep} />)}
            </Cells>
          </Cell>
        ))
      ) : (
        <Cell id="lista" className="ui-card ui-lane" style={{ gridColumn: 'span 12' }}>
          <Cells className="ui-region" budding={false}>
            {EPISODES.map((ep) => <Row key={ep.id} ep={ep} />)}
          </Cells>
        </Cell>
      )}
    </>
  );
}
