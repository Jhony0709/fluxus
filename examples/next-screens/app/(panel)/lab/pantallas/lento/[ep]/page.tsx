import { Cell, Part } from '@fluxus-ui/react/markup';
import { StageLink } from '@/components/StageLink';
import { EPISODES, wait } from '@/lib';
/** A screen that takes a while: `loading.tsx` stands in for it, and it arrives out of that skeleton. */
export default async function SlowEpisode({ params }: { params: Promise<{ ep: string }> }) {
  const { ep } = await params;
  await wait(1500);
  const episode = EPISODES.find((e) => e.id === ep) ?? EPISODES[0]!;
  return (
    <>
      <Cell id={episode.id} className="ui-card" style={{ gridColumn: 'span 12' }}>
        <Part id="title" as="h3" style={{ fontSize: 28 }}>{episode.title}</Part>
        <p>{episode.text} Aquí va el detalle completo del episodio, que ha tardado en llegar.</p>
        <p style={{ marginTop: 14 }}><StageLink id="back" href="/lab/pantallas">← Tablero</StageLink></p>
      </Cell>
      <Cell id="guion" from={episode.id} className="ui-card" style={{ gridColumn: 'span 4' }}><h3>Guion</h3><p>Gancho, desarrollo y cierre.</p></Cell>
      <Cell id="voz" from={episode.id} className="ui-card" style={{ gridColumn: 'span 4' }}><h3>Voz</h3><p>Locución generada.</p></Cell>
      <Cell id="render" from={episode.id} className="ui-card" style={{ gridColumn: 'span 4' }}><h3>Render</h3><p>Montaje final.</p></Cell>
    </>
  );
}
