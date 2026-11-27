import type { ReactNode } from 'react';
import { ScreenStage } from '@/components/ScreenStage';
export default function ScreensLayout({ children }: { children: ReactNode }) {
  return <ScreenStage>{children}</ScreenStage>;
}
