// What the topographic map draws of the ground as a walker reads it (ADR-0136), in the conventions
// of the OpenStreetMap map: tracks in brown dashes and footpaths in red dots, steps in short red
// bars, pedestrian streets as each map wants them (ADR-0138); streams in blue, and where they run
// dry, in dashes and dots on a bed of bare ground (ADR-0170); woods with small trees over their green; huts and shelters with their sign. All from the
// Protomaps base map (its "roads", "water", "landuse" and "pois" layers), so it is drawn offline
// wherever the map was downloaded. The tactical map draws its streams and woods with these layers
// too, in its own colours, and in Spain arrows the way streams flow (ADR-0140, ADR-0141).

import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';

import { themeColor } from '../../ui/theme.ts';
import { LANDMARKS_SOURCE } from './landmarks.ts';

/** The images these layers draw with, made as the map asks for them (terrain-images.ts). */
export const TREES_IMAGE = 'topo-trees';
export const HUT_IMAGE = 'topo-hut';

const TRACK = '#8a5523';
const FOOTPATH = '#e0503c';
/** The light edge that keeps a dashed way readable over woods and contour lines. */
const HALO = 'rgba(255, 255, 255, 0.6)';

/**
 * How ways off the streets are drawn: tracks in dashes, footpaths and steps in dots and bars, each
 * in a colour, over a halo that keeps them readable over woods and contour lines.
 */
export interface TrailLook {
  readonly track: string;
  readonly footpath: string;
  readonly halo: string;
}

/** The topographic map's, as OpenStreetMap's own map draws them: brown tracks, red footpaths. */
export const TOPO_TRAILS: TrailLook = { track: TRACK, footpath: FOOTPATH, halo: HALO };

/** Mountain huts and shelters: the image of their sign, and the colour of their name. */
export interface HutLook {
  readonly image: string;
  readonly name: string;
}

export const TOPO_HUTS: HutLook = { image: HUT_IMAGE, name: TRACK };

const detail: ExpressionSpecification = ['get', 'kind_detail'];
const isTrack: ExpressionSpecification = ['==', detail, 'track'];
const isSteps: ExpressionSpecification = ['==', detail, 'steps'];
const isPedestrian: ExpressionSpecification = ['==', detail, 'pedestrian'];
/** Ways on foot, by horse or by bike outside the streets: not pavements nor pedestrian streets. */
const isFootpath: ExpressionSpecification = [
  'all',
  ['==', ['get', 'kind'], 'path'],
  ['!', ['in', detail, ['literal', ['track', 'steps', 'sidewalk', 'pedestrian', 'pier']]]],
];
/** Each way of the ground, out of tunnels and off bridges, which keep the base map's look. */
const onGround: ExpressionSpecification = [
  'all',
  ['!', ['has', 'is_tunnel']],
  ['!', ['has', 'is_bridge']],
];

const width = (at13: number, at16: number, at18: number): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['zoom'],
  13,
  at13,
  16,
  at16,
  18,
  at18,
];

/** How pedestrian streets are drawn: as streets on the topographic map, apart on the urban one. */
export interface PedestrianLook {
  readonly line: string;
  readonly casing: string;
}

/**
 * The tracks, footpaths, steps and pedestrian streets, in place of the base map's one brown line
 * for them all (`other`, its "roads_other"), whose look stays for what is left of it: pavements and
 * the like.
 */
export function trailLayers(
  source: string,
  other: LayerSpecification,
  pedestrian: PedestrianLook,
  look: TrailLook,
): LayerSpecification[] {
  const common = { type: 'line', source, 'source-layer': 'roads', minzoom: 13 } as const;
  const trails: ExpressionSpecification = ['any', isTrack, isSteps, isFootpath, isPedestrian];
  return [
    {
      id: other.id,
      type: 'line',
      source,
      'source-layer': 'roads',
      filter: [
        'all',
        onGround,
        ['in', ['get', 'kind'], ['literal', ['other', 'path']]],
        ['!=', detail, 'pier'],
        ['!', trails],
      ],
      paint: other.type === 'line' ? (other.paint ?? {}) : {},
    },
    {
      ...common,
      id: 'pedestrian-casing',
      filter: ['all', onGround, isPedestrian],
      paint: { 'line-color': pedestrian.casing, 'line-width': width(2.5, 7.5, 16) },
    },
    {
      ...common,
      id: 'pedestrian',
      filter: ['all', onGround, isPedestrian],
      paint: { 'line-color': pedestrian.line, 'line-width': width(1.5, 6, 14) },
    },
    {
      ...common,
      id: 'trails-halo',
      filter: ['all', onGround, ['any', isTrack, isSteps, isFootpath]],
      paint: { 'line-color': look.halo, 'line-width': width(2.5, 4, 7) },
    },
    {
      ...common,
      id: 'trails-track',
      filter: ['all', onGround, isTrack],
      paint: {
        'line-color': look.track,
        'line-width': width(1, 1.8, 3),
        'line-dasharray': [3.5, 1.5],
      },
    },
    {
      ...common,
      id: 'trails-footpath',
      filter: ['all', onGround, isFootpath],
      paint: {
        'line-color': look.footpath,
        'line-width': width(1, 1.5, 2.5),
        'line-dasharray': [1, 1.5],
      },
    },
    {
      ...common,
      id: 'trails-steps',
      filter: ['all', onGround, isSteps],
      paint: {
        'line-color': look.footpath,
        'line-width': width(2.5, 4, 7),
        'line-dasharray': [0.35, 0.45],
      },
    },
  ];
}

/** A map's rivers and streams: their colour, and that of the ground of a dry riverbed. */
export interface StreamLook {
  readonly stream: string;
  readonly bed: string;
}

/**
 * Rivers and streams, in place of the base map's thin ones; over them, those that run dry, from the
 * landmarks (landmarks.ts, ADR-0170), as the base map does not keep which ones do: their bed of
 * bare ground hides the base map's line, and on it they run in dashes and dots, wider than a stream
 * and from further out, so that they stand out: a dry riverbed floods at once in a storm.
 */
export function streamLayers(source: string, look: StreamLook): LayerSpecification[] {
  const common = { type: 'line', source, 'source-layer': 'water' } as const;
  const dry = {
    type: 'line',
    source: LANDMARKS_SOURCE,
    'source-layer': 'dry',
    minzoom: 11,
  } as const;
  return [
    {
      ...common,
      id: 'streams-river',
      minzoom: 9,
      filter: ['==', ['get', 'kind'], 'river'],
      paint: { 'line-color': look.stream, 'line-width': width(1.2, 2.5, 4) },
    },
    {
      ...common,
      id: 'streams-stream',
      minzoom: 12,
      filter: ['==', ['get', 'kind'], 'stream'],
      paint: { 'line-color': look.stream, 'line-width': width(0.8, 1.6, 2.5) },
    },
    {
      ...dry,
      id: 'streams-dry-bed',
      paint: { 'line-color': look.bed, 'line-width': width(2.5, 4, 6) },
    },
    {
      ...dry,
      id: 'streams-dry',
      paint: {
        'line-color': look.stream,
        'line-width': width(1.2, 2, 3),
        'line-dasharray': [4, 1.5, 1, 1.5],
      },
    },
  ];
}

/**
 * Arrows the way rivers and streams flow, in Spain: IGN's map (its "hidrografia_lin" layer) draws
 * each watercourse downstream, which the OpenStreetMap map does not keep. From a valley's zoom.
 */
export function flowLayer(source: string, image: string): LayerSpecification {
  return {
    id: 'streams-flow',
    type: 'symbol',
    source,
    'source-layer': 'hidrografia_lin',
    minzoom: 14,
    filter: ['==', ['get', 'clase'], 'curso_natural'],
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 180,
      'icon-image': image,
      'icon-rotation-alignment': 'map',
      'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.9, 17, 1.25],
      'icon-padding': 4,
    },
  };
}

/** A texture over the woods' green, close enough to read the ground by: small trees, or dots. */
export function woodsLayer(source: string, image: string): LayerSpecification {
  return {
    id: 'woods-trees',
    type: 'fill',
    source,
    'source-layer': 'landuse',
    minzoom: 13,
    filter: ['in', ['get', 'kind'], ['literal', ['forest', 'wood']]],
    paint: {
      'fill-pattern': image,
      'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 1],
    },
  };
}

/** Mountain huts and shelters: their sign, and their name beside it. */
export function hutLayer(source: string, lang: string, look: HutLook): LayerSpecification {
  return {
    id: 'huts',
    type: 'symbol',
    source,
    'source-layer': 'pois',
    minzoom: 13,
    filter: ['in', ['get', 'kind'], ['literal', ['alpine_hut', 'shelter', 'wilderness_hut']]],
    layout: {
      'icon-image': look.image,
      'icon-size': 0.8,
      'text-field': ['coalesce', ['get', `name:${lang}`], ['get', 'name']],
      'text-font': ['Noto Sans Medium'],
      'text-size': 11,
      'text-offset': [0, 1.2],
      'text-anchor': 'top',
      'text-optional': true,
    },
    paint: {
      'text-color': look.name,
      'text-halo-color': themeColor('map-halo'),
      'text-halo-width': 1.5,
    },
  };
}
