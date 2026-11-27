# @fluxus-ui/react

React bindings for Fluxus: hooks for fine control and components for the common cases. Everything is a client component.

```sh
npm install @fluxus-ui/react @fluxus-ui/core
```

```tsx
import { Counter, Swap } from '@fluxus-ui/react';

export function Stats({ status, views }: { status: string; views: number }) {
  return (
    <p>
      <Swap direction="up">{status}</Swap> · <Counter value={views} />
    </p>
  );
}
```

A value that changes gives way to the next one, and a figure rolls to its new number.

`@fluxus-ui/react/base` is the same without cell layouts, `@fluxus-ui/react/lazy` has them with the engine loaded on demand, and `@fluxus-ui/react/markup` is for server components.

Design and decisions: [`SPEC.md`](https://github.com/Jhony0709/fluxus/blob/main/SPEC.md).

MIT
