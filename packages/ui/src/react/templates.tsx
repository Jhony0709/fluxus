import type { ReactNode } from 'react';
import { Cells } from '@fluxus-ui/react/lazy';
import { Cell } from '@fluxus-ui/react/markup';

const join = (...names: (string | undefined)[]): string => names.filter(Boolean).join(' ');

export interface ListDetailProps {
  list: ReactNode;
  /** What is chosen; without it the list takes the whole width. */
  detail?: ReactNode;
  /** The cell of the row it comes from: the detail is born out of it. */
  from?: string;
  /** The id of what it shows: another one hands its content over (SPEC §13). */
  version?: string;
  /** Name of the detail. */
  label?: string;
  listId?: string;
  detailId?: string;
  className?: string;
}

/** A list and, beside it, the detail of what is chosen in it (SPEC §14.28). */
export function ListDetail({ list, detail, from, version, label, listId = 'fx-list', detailId = 'fx-detail', className }: ListDetailProps) {
  return (
    <div className={join('fx-template', className)}>
      <Cells className="fx-list-detail" scheme="standard" budding={false}>
        {detail != null && detail !== false && (
          <Cell as="aside" id={detailId} from={from} version={version} aria-label={label} className="fx-list-detail__detail">
            {detail}
          </Cell>
        )}
        <Cell id={listId} className="fx-list-detail__list">
          {list}
        </Cell>
      </Cells>
    </div>
  );
}

export interface ThreePanelProps {
  header?: ReactNode;
  /** The steps, on the start side. */
  start?: ReactNode;
  /** The work, in the middle. */
  children?: ReactNode;
  /** The properties, on the end side. */
  end?: ReactNode;
  startLabel?: string;
  endLabel?: string;
  /** The version of the work: a tab that changes hands its content over. */
  version?: string;
  /** Prefix of the ids of its cells. Default: 'fx-three'. */
  id?: string;
  className?: string;
}

/** A header and three panels; the work comes first when there is no room for them side by side (SPEC §14.28). */
export function ThreePanel({ header, start, children, end, startLabel, endLabel, version, id = 'fx-three', className }: ThreePanelProps) {
  return (
    <div className={join('fx-template', className)}>
      <Cells className="fx-three" scheme="standard" budding={false}>
        {header != null && header !== false && (
          <Cell as="header" id={`${id}-header`} className="fx-three__header">
            {header}
          </Cell>
        )}
        <Cell id={`${id}-main`} version={version} className="fx-three__main">
          {children}
        </Cell>
        {start != null && start !== false && (
          <Cell as="aside" id={`${id}-start`} aria-label={startLabel} className="fx-three__start">
            {start}
          </Cell>
        )}
        {end != null && end !== false && (
          <Cell as="aside" id={`${id}-end`} aria-label={endLabel} className="fx-three__end">
            {end}
          </Cell>
        )}
      </Cells>
    </div>
  );
}
