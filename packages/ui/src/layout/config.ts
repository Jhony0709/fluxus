/**
 * The layout as data (SPEC §14.4): which shell, which grid, how dense. The
 * application stores it per user; these functions read it back safely, put a
 * tenant's default under it and a screen's own on top, and turn the result
 * into attributes. No DOM: the server calls them too.
 */

export const SHELLS = ['rail', 'rail-compact', 'top', 'dock', 'focus'] as const;
export const CONTENTS = ['fixed', 'fluid', 'narrow'] as const;
export const GRIDS = ['columns', 'auto', 'list', 'board', 'bento'] as const;
export const DETAILS = ['side', 'page', 'modal'] as const;
export const DENSITIES = ['compact', 'comfortable', 'spacious'] as const;

export interface LayoutSettings {
  /** Where the navigation is. `focus` has none. */
  shell: (typeof SHELLS)[number];
  /** How wide the content gets. */
  content: (typeof CONTENTS)[number];
  grid: (typeof GRIDS)[number];
  /** Least width of a column of the `auto` grid, in rem. */
  gridMin?: number;
  /** Where the detail of an item opens. */
  detail: (typeof DETAILS)[number];
  density: (typeof DENSITIES)[number];
}

export interface LayoutConfig extends LayoutSettings {
  version: 1;
  /** What a screen sets for itself, by the name the application gives it. */
  screens?: Record<string, Partial<LayoutSettings>>;
}

const BASE: LayoutSettings = { shell: 'rail', content: 'fixed', grid: 'auto', detail: 'side', density: 'comfortable' };

export const DEFAULT_LAYOUT: LayoutConfig = { version: 1, ...BASE };

const GRID_MIN = [8, 40] as const;
const SCREENS_MAX = 64;

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What is known and in range of something that claims to be settings; the rest is dropped. */
const settingsOf = (input: unknown): Partial<LayoutSettings> => {
  if (!isRecord(input)) return {};
  const out: Partial<LayoutSettings> = {};
  const shell = pick(input.shell, SHELLS);
  const content = pick(input.content, CONTENTS);
  const grid = pick(input.grid, GRIDS);
  const detail = pick(input.detail, DETAILS);
  const density = pick(input.density, DENSITIES);
  if (shell) out.shell = shell;
  if (content) out.content = content;
  if (grid) out.grid = grid;
  if (detail) out.detail = detail;
  if (density) out.density = density;
  if (typeof input.gridMin === 'number' && Number.isFinite(input.gridMin)) {
    out.gridMin = Math.min(GRID_MIN[1], Math.max(GRID_MIN[0], input.gridMin));
  }
  return out;
};

/**
 * Not every combination has room to exist: the ones that do not are turned
 * into the nearest one that does, never refused.
 */
export function admit<T extends LayoutSettings>(settings: T): T {
  const out = { ...settings };
  // A board needs the width a narrow column takes away.
  if (out.grid === 'board' && out.content === 'narrow') out.content = 'fluid';
  // Beside narrow content there is no column left for a detail.
  if (out.detail === 'side' && out.content === 'narrow') out.detail = 'page';
  return out;
}

/**
 * Read a stored configuration: whatever it is (an older version, a hand-edited
 * row, nothing), a complete and valid one comes out.
 */
export function parseLayoutConfig(input: unknown, base: LayoutSettings = DEFAULT_LAYOUT): LayoutConfig {
  const { shell, content, grid, detail, density, gridMin } = { ...base, ...settingsOf(input) };
  const out: LayoutConfig = { version: 1, ...admit({ shell, content, grid, detail, density }) };
  if (gridMin !== undefined) out.gridMin = gridMin;
  const screens = isRecord(input) && isRecord(input.screens) ? input.screens : null;
  if (screens) {
    const kept: Record<string, Partial<LayoutSettings>> = {};
    for (const [name, value] of Object.entries(screens).slice(0, SCREENS_MAX)) {
      const own = settingsOf(value);
      if (name.length <= 64 && Object.keys(own).length > 0) kept[name] = own;
    }
    if (Object.keys(kept).length > 0) out.screens = kept;
  }
  return out;
}

/**
 * What a screen is laid out with. Each layer sets what it has an opinion on,
 * from the least specific to the most: the tenant's default, the user's
 * choice, and that screen's own within each.
 */
export function resolveLayout(layers: readonly unknown[], screen?: string): LayoutSettings {
  let settings: LayoutSettings = { ...BASE };
  for (const layer of layers) {
    settings = { ...settings, ...settingsOf(layer) };
    const own = screen !== undefined && isRecord(layer) && isRecord(layer.screens) ? layer.screens[screen] : undefined;
    settings = { ...settings, ...settingsOf(own) };
  }
  return admit(settings);
}

/** The attributes of the shell element. The stylesheet does the rest. */
export function layoutAttrs(settings: LayoutSettings): Record<string, string> {
  return {
    'data-fx-shell': settings.shell,
    'data-fx-content': settings.content,
    'data-fx-grid': settings.grid,
    'data-fx-detail': settings.detail,
    'data-fx-density': settings.density,
  };
}

/** The custom properties of the shell element, as an inline style. */
export function layoutStyle(settings: LayoutSettings): Record<string, string> {
  return settings.gridMin === undefined ? {} : { '--fx-grid-min': `${settings.gridMin}rem` };
}
