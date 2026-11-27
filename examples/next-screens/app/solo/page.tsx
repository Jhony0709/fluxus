import { Cell } from '@fluxus-ui/react/markup';
import { StageLink } from '@/components/StageLink';
export const dynamic = 'force-dynamic';
export default function SoloA() {
  return (
    <>
      <Cell id="a" className="ui-card" style={{ gridColumn: 'span 6' }}><h3>A</h3><p><StageLink id="to-b" href="/solo/b">Ir a B</StageLink></p></Cell>
      <Cell id="b" className="ui-card" style={{ gridColumn: 'span 6' }}><h3>B</h3><p>Bloque B.</p></Cell>
    </>
  );
}
