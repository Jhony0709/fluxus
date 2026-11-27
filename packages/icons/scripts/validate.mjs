// Every icon follows the drawing rules (SPEC §14.36), or the build stops.
import * as icons from '../dist/index.js';

const defs = Object.values(icons).filter((v) => v && typeof v === 'object' && Array.isArray(v.parts));
const problems = defs.flatMap((def) => icons.validateIcon(def));
const names = defs.map((d) => d.name);
for (const name of names) if (names.indexOf(name) !== names.lastIndexOf(name)) problems.push(`${name}: the name is repeated`);
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${defs.length} icons follow the rules`);
