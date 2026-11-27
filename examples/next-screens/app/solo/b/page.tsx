import { Cell } from '@fluxus-ui/react/markup';
import { StageLink } from '@/components/StageLink';
export const dynamic = 'force-dynamic';
export default function SoloB() {
  return (
    <>
      <Cell id="b" className="ui-card" style={{ gridColumn: 'span 12' }}><h3>B</h3><p>Bloque B, ahora a todo el ancho. <StageLink id="to-a" href="/solo">Volver</StageLink></p></Cell>
    </>
  );
}
