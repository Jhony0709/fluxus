# @fluxus-ui/ui

The interface layer of Fluxus: design tokens with themes as data, layouts a user configures, navigation, form fields, what opens over the page, what shows content, toasts and templates. Its motion comes from `@fluxus-ui/core`.

```sh
npm install @fluxus-ui/ui @fluxus-ui/core @fluxus-ui/icons @fluxus-ui/react
```

```tsx
import '@fluxus-ui/ui/tokens.css';
import '@fluxus-ui/ui/styles.css';
import { Button, Field, Input } from '@fluxus-ui/ui/react';

export function SignIn() {
  return (
    <form>
      <Field label="Email" hint="The one you signed up with">
        <Input type="email" name="email" />
      </Field>
      <Button variant="primary" type="submit">
        Sign in
      </Button>
    </form>
  );
}
```

`styles.css` is every sheet in one. Each component also has its own (`@fluxus-ui/ui/button.css`, `@fluxus-ui/ui/dialog.css`…), for an app that ships only what it uses.

Entries: `/react` (client components), `/markup` (server components), `/theme` (the token engine: `tokensToCss`, `validateTheme`), `/layout`, `/nav`, `/atoms`, `/forms`, `/disclosure` and `/toast` (the same behaviours without React).

A theme is a tokens file. A theme may add its app's own tokens under the group `app`; everything else is a closed contract, checked for contrast, touch target and text size.

For React Native, the same theme file gives a theme for [`@fluxus-ui/native`](https://www.npmjs.com/package/@fluxus-ui/native):

```sh
npx fluxus-native-theme --theme its.tokens.json --out its-theme.ts
```

Design and decisions: [`SPEC.md`](https://github.com/Jhony0709/fluxus/blob/main/SPEC.md), §14.

MIT
