// Fails when a rules-off build (VITE_RULES_ENABLED=false) still carries D&D rules text. Run after `vite build`:
//   VITE_RULES_ENABLED=false npm run build && node scripts/check-no-rules.mjs [dist]
// On a hit: something App.jsx imports pulls in characters/, encounters/ or encyclopedia/ rules code. Import it from
// rulesRoutes.jsx instead. checkNoRules.test.js keeps the phrases honest (each must still exist in the source).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const RULES_PHRASES = [
  'Rune Knight', 'Psi Warrior', 'Echo Knight', "Commander's Strike", 'superiority di', 'Metamagic', 'Sneak Attack',
  'Wild Shape', 'Bardic Inspiration', 'Eldritch Blast', 'Divine Smite', 'Great Weapon Master',
];

export function findRules(dir) {
  const files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.(js|css|html|json|map)$/.test(f));
  const hits = files.flatMap((f) => {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    return RULES_PHRASES.filter((p) => text.includes(p)).map((p) => `${f}: ${p}`);
  });
  return { scanned: files.length, hits };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { scanned, hits } = findRules(path.resolve(process.argv[2] ?? 'dist'));
  if (!scanned || hits.length) {
    console.error(scanned ? `Rules text in the rules-off build:\n  ${hits.join('\n  ')}` : 'No built files found: run the build first.');
    process.exit(1);
  }
  console.log(`No rules text in ${scanned} built files.`);
}
