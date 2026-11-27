import { Cell, Part } from '@fluxus-ui/react/markup';
import { StageLink } from '@/components/StageLink';
import { EPISODES } from '@/lib';
export default async function Board() {
  return (
    <>
      <Cell id="titulo" style={{ gridColumn: 'span 12' }}>
        <h1 className="ui-title">Tablero</h1>
        <p className="ui-subtitle">Pulsa un episodio: la pantalla siguiente nace de su tarjeta.</p>
      </Cell>
      {EPISODES.map((ep) => (
        <Cell key={ep.id} id={ep.id} className="ui-card" style={{ gridColumn: 'span 4' }}>
          <Part id="title" as="h3">{ep.title}</Part>
          <p>{ep.text}</p>
          <p style={{ marginTop: 14 }}><StageLink id={`open-${ep.id}`} href={`/lab/pantallas/${ep.id}`}>Abrir</StageLink> · <StageLink id={`slow-${ep.id}`} href={`/lab/pantallas/lento/${ep.id}`}>Despacio</StageLink></p>
        </Cell>
      ))}
      <Cell id="relleno" className="ui-card" style={{ gridColumn: 'span 12', height: 900 }}><h3>Relleno</h3><p>Para probar el scroll.</p></Cell>
    </>
  );
}
