import { z } from 'zod';

/**
 * PIXELSTRIKE map format, version 1.
 *
 * Coordinates are metres, +Y up. Brushes are positioned by the centre of their bounding box.
 * Props and markers are positioned by their base (the point that sits on the floor).
 * See docs/map-format.md for the full description.
 */

export const MAP_FORMAT = 'pixelstrike.map';
export const MAP_VERSION = 1;
export const MAP_LIMITS = {
  brushes: 5000,
  props: 5000,
  markers: 512,
  materials: 64,
  coordinate: 1024,
} as const;

const Id = z.string().min(1).max(64);
const Coord = z.number().min(-MAP_LIMITS.coordinate).max(MAP_LIMITS.coordinate);
const Vec3 = z.tuple([Coord, Coord, Coord]);
const Extent = z.number().positive().max(512);
const Size3 = z.tuple([Extent, Extent, Extent]);
const RotY = z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]);
const MatIndex = z.number().int().min(0);
const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'expected a colour like #a0b1c2');

const MaterialSlots = z.object({
  all: MatIndex,
  top: MatIndex.optional(),
  bottom: MatIndex.optional(),
  side: MatIndex.optional(),
});

const brushBase = {
  id: Id,
  pos: Vec3,
  /** [width (local X), height, length (local Z)] before rotation. */
  size: Size3,
  /** Rotation around Y in 90 degree steps. Wedges and stairs rise towards local +Z. */
  rotY: RotY.default(0),
  mat: MaterialSlots,
  collides: z.boolean().default(true),
  blocksBullets: z.boolean().default(true),
};

export const BoxBrushSchema = z.object({ shape: z.literal('box'), ...brushBase });
export const WedgeBrushSchema = z.object({ shape: z.literal('wedge'), ...brushBase });
export const StairsBrushSchema = z.object({
  shape: z.literal('stairs'),
  ...brushBase,
  steps: z.number().int().min(1).max(64),
});
export const BrushSchema = z.discriminatedUnion('shape', [BoxBrushSchema, WedgeBrushSchema, StairsBrushSchema]);

export const PropSchema = z.object({
  id: Id,
  prefab: Id,
  pos: Vec3,
  /** Free rotation in degrees around Y. */
  rotY: z.number().min(-360).max(360).default(0),
  scale: z.number().min(0.25).max(4).default(1),
  tint: HexColor.optional(),
});

export const TeamSchema = z.enum(['attack', 'defend', 'any']);

export const SpawnMarkerSchema = z.object({
  type: z.literal('spawn'),
  id: Id,
  team: TeamSchema.default('any'),
  pos: Vec3,
  /** Facing in degrees; 0 looks down -Z. */
  yaw: z.number().default(0),
});

export const BombsiteMarkerSchema = z.object({
  type: z.literal('bombsite'),
  id: Id,
  label: z.string().min(1).max(8),
  pos: Vec3,
  size: Size3,
});

export const DummyMarkerSchema = z.object({
  type: z.literal('dummy'),
  id: Id,
  pos: Vec3,
  yaw: z.number().default(0),
  motion: z.enum(['static', 'strafe']).default('static'),
  strafeWidth: z.number().min(0).max(20).default(3),
});

export const MarkerSchema = z.discriminatedUnion('type', [SpawnMarkerSchema, BombsiteMarkerSchema, DummyMarkerSchema]);

export const EnvironmentOverridesSchema = z.object({
  skyColor: HexColor.optional(),
  horizonColor: HexColor.optional(),
  fogColor: HexColor.optional(),
  fogDensity: z.number().min(0).max(0.5).optional(),
  sunColor: HexColor.optional(),
  sunIntensity: z.number().min(0).max(10).optional(),
  sunDirection: z.tuple([z.number(), z.number(), z.number()]).optional(),
  ambientColor: HexColor.optional(),
  groundColor: HexColor.optional(),
  ambientIntensity: z.number().min(0).max(10).optional(),
});

/** Atmosphere lives apart from geometry so a map can be re-skinned without touching its layout. */
export const EnvironmentSchema = z.object({
  preset: Id,
  overrides: EnvironmentOverridesSchema.default({}),
});

export const MapSchema = z.object({
  format: z.literal(MAP_FORMAT),
  version: z.literal(MAP_VERSION),
  meta: z.object({
    id: Id,
    name: z.string().min(1).max(64),
    author: z.string().max(64).default(''),
    modes: z.array(z.enum(['practice', 'tdm', 'bomb'])).min(1),
    gridSize: z.number().positive().max(8).default(0.25),
  }),
  /** Material ids, referenced by index from brushes. */
  materials: z.array(Id).min(1).max(MAP_LIMITS.materials),
  brushes: z.array(BrushSchema).max(MAP_LIMITS.brushes),
  props: z.array(PropSchema).max(MAP_LIMITS.props).default([]),
  markers: z.array(MarkerSchema).max(MAP_LIMITS.markers),
  environment: EnvironmentSchema,
});

export type MapData = z.output<typeof MapSchema>;
export type Brush = z.output<typeof BrushSchema>;
export type Prop = z.output<typeof PropSchema>;
export type Marker = z.output<typeof MarkerSchema>;
export type SpawnMarker = z.output<typeof SpawnMarkerSchema>;
export type DummyMarker = z.output<typeof DummyMarkerSchema>;
export type BombsiteMarker = z.output<typeof BombsiteMarkerSchema>;
export type EnvironmentOverrides = z.output<typeof EnvironmentOverridesSchema>;
