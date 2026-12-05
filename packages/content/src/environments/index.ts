import type { EnvironmentOverrides } from '@pixelstrike/sim';

/** A complete atmosphere. Maps reference a preset by id and may override any field. */
export type EnvironmentSettings = Required<EnvironmentOverrides>;

export const ENVIRONMENTS: ReadonlyMap<string, EnvironmentSettings> = new Map([
  [
    'industrial-day',
    {
      skyColor: '#8fb4c9',
      horizonColor: '#d8d2bf',
      fogColor: '#b9c4c4',
      fogDensity: 0.012,
      sunColor: '#fff1d6',
      sunIntensity: 2.2,
      sunDirection: [-0.45, 0.8, 0.35],
      ambientColor: '#bcd3e6',
      groundColor: '#5b5248',
      ambientIntensity: 1.1,
    },
  ],
  [
    'neon-night',
    {
      skyColor: '#141026',
      horizonColor: '#3a1d4f',
      fogColor: '#221a3a',
      fogDensity: 0.03,
      sunColor: '#8fa8ff',
      sunIntensity: 0.9,
      sunDirection: [0.3, 0.9, -0.2],
      ambientColor: '#ff4fa8',
      groundColor: '#10233a',
      ambientIntensity: 0.9,
    },
  ],
]);

export function resolveEnvironment(preset: string, overrides: EnvironmentOverrides): EnvironmentSettings {
  const base = ENVIRONMENTS.get(preset) ?? ENVIRONMENTS.get('industrial-day')!;
  const out = { ...base };
  for (const [k, v] of Object.entries(overrides)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}
