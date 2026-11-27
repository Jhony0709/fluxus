'use client';
import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Cells } from '@fluxus-ui/react';

/**
 * The stage of a group of screens. It lives in a layout, so a navigation does
 * not replace it: the blocks of the next screen take the place of the current
 * ones inside it, and Fluxus animates the difference.
 */
export function ScreenStage({ children, appear }: { children: ReactNode; appear?: boolean }) {
  // The pathname changes in the commit that swaps the page: this render lets Cells measure just before it.
  usePathname();
  return (
    <Cells className="ui-stage" id="stage" budding={false} stagger={35} fadeInDelay={120} appear={appear}>
      {children}
    </Cells>
  );
}
