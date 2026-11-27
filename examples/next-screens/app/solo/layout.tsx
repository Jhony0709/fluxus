import type { ReactNode } from 'react';
import { ScreenStage } from '@/components/ScreenStage';
// A stage with nothing above it: it also brings its first screen in.
export default function SoloLayout({ children }: { children: ReactNode }) {
  return (<main className="ui-page"><ScreenStage appear>{children}</ScreenStage></main>);
}
