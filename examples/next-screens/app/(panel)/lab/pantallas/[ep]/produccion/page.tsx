import { Cell, Part } from '@fluxus-ui/react/markup';
import { StageLink } from '@/components/StageLink';
import { EPISODES, wait } from '@/lib';
export default async function Production({ params }: { params: Promise<{ ep: string }> }) {
  const { ep } = await params;
  await wait(300);
  const episode = EPISODES.find((e) => e.id === ep) ?? EPISODES[0]!;
  return (
    <>
      <Cell id="render" className="ui-card" style={{ gridColumn: 'span 8', minHeight: 220 }}><h3>Render</h3><p>El montaje ocupa ahora el centro.</p></Cell>
      <Cell id={episode.id} className="ui-card" style={{ gridColumn: 'span 4' }}>
        <Part id="title" as="h3">{episode.title}</Part>
        <p><StageLink id="back-ep" href={`/lab/pantallas/${episode.id}`}>← Episodio</StageLink></p>
      </Cell>
      <Cell id="guion-texto" from="guion" className="ui-card" style={{ gridColumn: 'span 6' }}><h3>Texto</h3><p>El guion, línea a línea.</p></Cell>
      <Cell id="guion-tomas" from="guion" className="ui-card" style={{ gridColumn: 'span 6' }}><h3>Tomas</h3><p>Qué se ve en cada frase.</p></Cell>
    </>
  );
}
