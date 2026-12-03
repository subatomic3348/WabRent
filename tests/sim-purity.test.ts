import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The simulation must run unchanged in the browser and on the server, and produce the same
 * result from the same inputs. These rules keep engine, DOM and non-deterministic calls out of it.
 */
const SIM_SRC = join(__dirname, '../packages/sim/src');
const FORBIDDEN: [RegExp, string][] = [
  [/from\s+['"](three|react|react-dom|zustand)['"]/, 'rendering or UI import'],
  [/from\s+['"]node:/, 'Node API import'],
  [/Math\.random\s*\(/, 'Math.random (use rngNext)'],
  [/Date\.now\s*\(|new Date\s*\(/, 'wall-clock time'],
  [/performance\.now\s*\(/, 'wall-clock time'],
  [/\b(window|document|localStorage|requestAnimationFrame)\b/, 'browser global'],
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('sim purity', () => {
  it('has no engine, DOM or non-deterministic dependencies', () => {
    const problems: string[] = [];
    for (const file of files(SIM_SRC)) {
      const src = readFileSync(file, 'utf8');
      for (const [re, why] of FORBIDDEN) if (re.test(src)) problems.push(`${file}: ${why}`);
    }
    expect(problems).toEqual([]);
  });
});
