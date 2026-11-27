'use client';
import { useTransition, type MouseEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

/** A real link that stays put while the next screen loads and says so with `data-pending`. */
export function StageLink({ href, className, children, id }: { href: string; className?: string; children: ReactNode; id?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    start(() => router.push(href));
  };
  return (<Link id={id} href={href} className={className} onClick={go} data-pending={pending ? '' : undefined}>{children}</Link>);
}
