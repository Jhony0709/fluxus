import type { ReactNode } from 'react';
import Link from 'next/link';
export const dynamic = 'force-dynamic';
export default async function PanelLayout({ children }: { children: ReactNode }) {
  return (<><header className="ui-topbar"><Link href="/">Social Studio</Link><span>usuario</span></header>{children}</>);
}
