import testRange from './test-range.json';
import saltworks from './saltworks.json';

/** Built-in maps ship as raw JSON in the same format as player-made maps and go through the same validator. */
export const BUILTIN_MAPS: Readonly<Record<string, unknown>> = {
  saltworks,
  test_range: testRange,
};
