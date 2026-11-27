'use client';
import { useParams } from 'next/navigation';
import { Skeleton } from '@fluxus-ui/react';
import { Bone, Cell, Part } from '@fluxus-ui/react/markup';

/** The layout of the screen, before its content: the same cells, with bones where the values will be. */
export default function Loading() {
  const { ep } = useParams<{ ep: string }>();
  return (
    <Skeleton>
      <Cell id={ep} className="ui-card" style={{ gridColumn: 'span 12' }} aria-busy="true">
        <Part id="title" as="h3" style={{ fontSize: 28 }}><Bone width="30%" /></Part>
        <p><Bone lines={2} /></p>
        <p style={{ marginTop: 14 }}><Bone width={90} /></p>
      </Cell>
      {['guion', 'voz', 'render'].map((id) => (
        <Cell key={id} id={id} from={ep} className="ui-card" style={{ gridColumn: 'span 4' }} aria-busy="true">
          <h3><Bone width="45%" /></h3>
          <p><Bone width="80%" /></p>
        </Cell>
      ))}
    </Skeleton>
  );
}
