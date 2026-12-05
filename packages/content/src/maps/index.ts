import testRange from './test-range.json';

/** Built-in maps ship as raw JSON in the same format as player-made maps and go through the same validator. */
export const BUILTIN_MAPS: Readonly<Record<string, unknown>> = {
  test_range: testRange,
};
