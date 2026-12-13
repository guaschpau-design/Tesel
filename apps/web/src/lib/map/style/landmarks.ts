// The landmarks of the maps (ADR-0170), OpenStreetMap's, from the archive the app's server builds
// every week (apps/server/src/maps/build-landmarks.ts) and the app downloads with each area:
// - high-voltage power lines, dark grey as a paper map draws them, their voltage along them and a
//   small square at each tower: obstacles to a helicopter or a drone, landmarks across country;
// - telecommunication masts with their sign: landmarks, and high ground for a radio repeater;
// - peaks with a triangle, their name and their height, the highest first where they crowd;
// - care homes for the elderly, on the urban map, tinted as their own use: where many people
//   cannot leave on their own.
// The topographic and tactical maps draw them all but the care homes; the urban map, all but the
// peaks.

import type { LayerSpecification, SourceSpecification } from 'maplibre-gl';

import { themeColor } from '../../ui/theme.ts';
import { tileUrlTemplate } from '../tiles/protocol.ts';
import {
  LANDMARKS_MAX_ZOOM,
  LANDMARKS_MIN_ZOOM,
  OPENSTREETMAP_ATTRIBUTION,
} from '../tiles/sources.ts';

export const LANDMARKS_SOURCE = 'landmarks';

/** The images these layers draw with, made as the map asks for them (terrain-images.ts). */
export const TOWER_IMAGE = 'landmark-tower';
export const MAST_IMAGE = 'landmark-mast';
export const PEAK_IMAGE = 'landmark-peak';

/** Power lines, their towers and masts, in the dark grey of a paper map's. */
export const LANDMARK_INK = '#3a3a3a';
/** Peaks, and their heights in a brown as the contour lines'. */
export const PEAK_INK = '#1f1a14';
const PEAK_HEIGHT_INK = '#5a3f22';
/** Care homes: a pink as the other uses of buildings of the urban map (urban.ts). */
const CARE_HOME = { fill: '#e6c6d8', edge: '#b48aa2', name: '#7a3a5e' };

export function landmarksSource(): SourceSpecification {
  return {
    type: 'vector',
    tiles: [tileUrlTemplate('landmarks')],
    minzoom: LANDMARKS_MIN_ZOOM,
    maxzoom: LANDMARKS_MAX_ZOOM,
    attribution: OPENSTREETMAP_ATTRIBUTION,
  };
}

const common = (layer: string) => ({ source: LANDMARKS_SOURCE, 'source-layer': layer }) as const;

/** Power lines, over the ground and its relief: a hair from a valley's zoom, a line close up. */
export function powerLineLayer(): LayerSpecification {
  return {
    ...common('power'),
    id: 'power-lines',
    type: 'line',
    minzoom: 10,
    paint: {
      'line-color': LANDMARK_INK,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 13, 1, 17, 2],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 13, 0.9],
    },
  };
}

/** Care homes' grounds and buildings, tinted over the buildings, on the urban map. */
export function careHomeLayer(): LayerSpecification {
  return {
    ...common('care'),
    id: 'care-homes',
    type: 'fill',
    minzoom: 14,
    filter: ['==', ['geometry-type'], 'Polygon'],
    paint: {
      'fill-color': CARE_HOME.fill,
      'fill-opacity': 0.75,
      'fill-outline-color': CARE_HOME.edge,
    },
  };
}

/** The halo every landmark's text has, as the other names of the map. */
function text(colour: string) {
  return {
    'text-color': colour,
    'text-halo-color': themeColor('map-halo'),
    'text-halo-width': 1.4,
  };
}

/**
 * The towers, masts and voltages, under every name of the map: what is in the way, not what a
 * place is called.
 */
export function landmarkMarks(): LayerSpecification[] {
  return [
    {
      ...common('tower'),
      id: 'power-towers',
      type: 'symbol',
      minzoom: 14,
      layout: {
        'icon-image': TOWER_IMAGE,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.6, 17, 1],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
    {
      ...common('power'),
      id: 'power-voltages',
      type: 'symbol',
      minzoom: 14,
      filter: ['has', 'voltage'],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 400,
        'text-field': ['concat', ['to-string', ['get', 'voltage']], ' kV'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 10,
        'text-offset': [0, -0.8],
        'text-max-angle': 30,
      },
      paint: text(LANDMARK_INK),
    },
    {
      ...common('mast'),
      id: 'masts',
      type: 'symbol',
      minzoom: 13,
      layout: {
        'icon-image': MAST_IMAGE,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 13, 0.7, 16, 1],
        'icon-allow-overlap': true,
        'text-field': ['coalesce', ['get', 'name'], ''],
        'text-font': ['Noto Sans Medium'],
        'text-size': 10.5,
        'text-offset': [0, 1.3],
        'text-anchor': 'top',
        'text-optional': true,
        'text-max-width': 8,
      },
      paint: text(LANDMARK_INK),
    },
  ];
}

/**
 * The peaks with their height, as the national mapping agency's map writes them. Over the names
 * of the terrain, which name many of the same peaks: where both are, the peak keeps its place and
 * the other name gives way; where they crowd, the highest peaks keep theirs.
 */
export function peakLayer(): LayerSpecification {
  return {
    ...common('peak'),
    id: 'peaks',
    type: 'symbol',
    minzoom: 11,
    layout: {
      'symbol-sort-key': ['-', ['get', 'ele']],
      'icon-image': PEAK_IMAGE,
      'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.7, 15, 1],
      'text-field': [
        'format',
        ['coalesce', ['get', 'name'], ''],
        { 'font-scale': 1, 'text-font': ['literal', ['Noto Sans Medium']] },
        ['case', ['has', 'name'], '\n', ''],
        {},
        ['concat', ['to-string', ['get', 'ele']], ' m'],
        { 'font-scale': 0.9, 'text-color': PEAK_HEIGHT_INK },
      ],
      'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 11, 10, 15, 12],
      'text-anchor': 'left',
      'text-offset': [0.8, 0],
      'text-justify': 'left',
      'text-max-width': 9,
    },
    paint: text(PEAK_INK),
  };
}

/** The care homes' names, close up, over the tinted buildings. */
export function careHomeNameLayer(): LayerSpecification {
  return {
    ...common('care'),
    id: 'care-home-names',
    type: 'symbol',
    minzoom: 16,
    filter: ['has', 'name'],
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Medium'],
      'text-size': 11.5,
      'text-max-width': 8,
    },
    paint: text(CARE_HOME.name),
  };
}
