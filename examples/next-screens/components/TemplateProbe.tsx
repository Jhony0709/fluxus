'use client';
import { useEffect } from 'react';
export function TemplateProbe() {
  useEffect(() => { const w = window as unknown as { __templateMounts?: number }; w.__templateMounts = (w.__templateMounts ?? 0) + 1; }, []);
  return null;
}
