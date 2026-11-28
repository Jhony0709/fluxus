# @fluxus-ui/icons

Live icons for Fluxus. An icon is data: the engine moves it between its states on a spring, and its markup is the same icon standing still.

```sh
npm install @fluxus-ui/icons
```

```ts
import { attachIcon, bell, check, iconMarkup } from '@fluxus-ui/icons';

// The icon standing still, as markup: for a server, or for no framework at all.
slot.innerHTML = iconMarkup(check);

// The same icon, alive: it moves between its states on a spring.
const icon = attachIcon(svg, bell);
icon.destroy();
```

With React (an optional peer):

```tsx
import { bell } from '@fluxus-ui/icons';
import { Icon } from '@fluxus-ui/icons/react';

export const Bell = () => <Icon icon={bell} label="Notifications" />;
```

Without `label` an icon is decoration, hidden from a screen reader.

On React Native, `@fluxus-ui/native/icon` moves the same icons on the UI thread. It reads them with `poseOf`, `parse` and `ICON_SPRINGS`, exported for that: the springs are the same on every platform.

For what cannot draw an SVG of React, such as a native tab bar, `fluxus-icons-png` writes the icons at rest as tintable PNG (black on transparent) at 1x, 2x and 3x. It needs `@resvg/resvg-js` as a dev dependency:

```sh
npx fluxus-icons-png --out assets/tabs --size 24 --icons chat,users,book
```

Design and decisions: [`SPEC.md`](https://github.com/Jhony0709/fluxus/blob/main/SPEC.md), §14.36 and §15.12.

MIT
