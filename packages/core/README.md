# @fluxus-ui/core

The engine of Fluxus: motion primitives for the DOM in plain TypeScript, with no dependencies. Interfaces should feel alive: nothing pops in, nothing jumps. Everything transforms through springs and continuous paths.

```sh
npm install @fluxus-ui/core
```

```ts
import { attachPress, createMorph, staggerIn, staggerOut } from '@fluxus-ui/core';

// A container stretches into its new content instead of swapping it.
const morph = createMorph(card, { spring: 'smooth' });
await morph.to(() => card.replaceChildren(next));

// Nothing pops in or out: children arrive and leave one after another.
staggerIn(list.children, { delayStep: 70 });
await staggerOut(list.children, { delayStep: 40 });

// What is pressed gives a little, and springs back.
attachPress(button, { spring: 'snappy' });
```

It honours `prefers-reduced-motion`: with it on, changes are immediate.

`@fluxus-ui/core/base` is everything but the cell layout engine, and `@fluxus-ui/core/cells` is that engine alone, for whoever wants to load it apart.

For React, see [`@fluxus-ui/react`](https://www.npmjs.com/package/@fluxus-ui/react); for components, [`@fluxus-ui/ui`](https://www.npmjs.com/package/@fluxus-ui/ui). Design and decisions: [`SPEC.md`](https://github.com/Jhony0709/fluxus/blob/main/SPEC.md).

MIT
