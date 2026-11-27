import type { ReactNode } from 'react';
import { TemplateProbe } from '@/components/TemplateProbe';
// Same place as social-studio's PageTransition: is it remounted when only a deeper segment changes?
export default function PanelTemplate({ children }: { children: ReactNode }) {
  return (<main className="ui-page"><TemplateProbe />{children}</main>);
}
