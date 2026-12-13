// MapLibre styles for each base map (ADR-0120): the Protomaps OpenStreetMap map as a topographic
// map, with contour lines and names of the terrain (topo.ts); as an urban map, for a town's streets,
// house numbers and buildings (urban.ts, ADR-0137); the national orthophotos
// (tiles/ortho.ts) with our labels over them; or the same OpenStreetMap map as the tactical map, read
// as a military map in coyote, the sand of military kit (tactical.ts, ADR-0141, ADR-0144). The
// vector maps draw OpenStreetMap's landmarks too: power lines, masts, peaks and care homes
// (landmarks.ts, ADR-0170). Each base map has its own look, whatever the app's. All are
// served through our tile protocol (tiles/protocol.ts), so downloaded areas work offline whichever
// is shown.

import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps';
import type {
  HillshadeLayerSpecification,
  LayerSpecification,
  SkySpecification,
  SourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';

import { lookOfMap, themeColor, type MapTheme } from '../../ui/theme.ts';
import { CONTOURS_MAX_ZOOM, CONTOURS_MIN_ZOOM, contourTileUrl } from './contours.ts';
import { SLOPE_MAX_ZOOM, SLOPE_MIN_ZOOM, slopeTileUrl } from './slope.ts';
import { tileUrlTemplate } from '../tiles/protocol.ts';
import {
  NAMES_ATTRIBUTION,
  BASEMAP_MAX_ZOOM,
  IGN_MAX_ZOOM,
  ORTHO_ATTRIBUTION,
  ORTHO_MAX_ZOOM,
  TERRAIN_ATTRIBUTION,
  TERRAIN_MAX_ZOOM,
  TERRAIN_TILE_SIZE,
} from '../tiles/sources.ts';
import {
  CONTOURS_SOURCE,
  contourLayers,
  NAMES_SOURCE,
  terrainNameLayers,
  topoFlavor,
  topoNames,
  TOPO_PEDESTRIAN,
  TOPO_STREAMS,
} from './topo.ts';
import { TACTICAL_LOOK, tacticalFlavor, tacticalGround, tacticalNames } from './tactical.ts';
import {
  flowLayer,
  hutLayer,
  streamLayers,
  TOPO_HUTS,
  TOPO_TRAILS,
  trailLayers,
  TREES_IMAGE,
  woodsLayer,
  type PedestrianLook,
  type StreamLook,
  type TrailLook,
} from './trails.ts';
import {
  urbanRaisedBuildings,
  URBAN_HOUSE_NUMBER,
  URBAN_PEDESTRIAN,
  URBAN_STREAMS,
  urbanFlavor,
  urbanLayers,
} from './urban.ts';
import {
  careHomeLayer,
  careHomeNameLayer,
  landmarkMarks,
  LANDMARKS_SOURCE,
  landmarksSource,
  peakLayer,
  powerLineLayer,
} from './landmarks.ts';
import { AID_SOURCE, aidPointsSource } from '../../services/aid-points.ts';
import { BUILDINGS_SOURCE, buildingsSource, withBuildings } from './buildings.ts';
import { houseNumberLayer } from './house-numbers.ts';

export const BASE_MAPS = ['topo', 'urban', 'aerial', 'tactical'] as const;
export type BaseMap = (typeof BASE_MAPS)[number];

/** The style's name for the vector base map, in the Protomaps schema. Every style has it. */
export const BASEMAP_SOURCE = 'protomaps';

const OSM_ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a> · ' +
  '<a href="https://protomaps.com" target="_blank">Protomaps</a>';

const ORTHO_SOURCE = 'ortho';
const RELIEF_SOURCE = 'terrain';
/**
 * The same elevation tiles again for the ground raised in 3D, as MapLibre advises. How high it is
 * raised goes with the zoom (map/ground.svelte.ts), so the style leaves it to the map.
 */
const GROUND_SOURCE = 'terrain-3d';
const SLOPE_SOURCE = 'slope';

export interface StyleChoice {
  readonly base: BaseMap;
  /** Shading of the terrain, over the base map's ground and under its lines and names. */
  readonly relief: boolean;
  /** The ground raised in 3D (ADR-0102). */
  readonly threeD: boolean;
  /** Decluttered, only the names of places (ADR-0151). */
  readonly declutter: boolean;
  /** The slopes a vehicle can or cannot climb, over the ground (slope.ts, ADR-0155). */
  readonly slope: boolean;
  readonly lang: string;
}

/**
 * The look of a base map, which what is drawn over it follows (ui/theme.ts): coyote for the
 * tactical map, light for the others; labels over photographs are drawn light on dark by the style
 * itself.
 */
function mapThemeOf(base: BaseMap): MapTheme {
  return base === 'tactical' ? 'coyote' : 'light';
}

/** A base map in three bands, so that the relief shading can go between the first two. */
interface BaseMapLayers {
  readonly sources: Readonly<Record<string, SourceSpecification>>;
  /** What the relief shades: land, water, roads. */
  readonly ground: LayerSpecification[];
  /** Lines drawn over the shading. */
  readonly lines: LayerSpecification[];
  readonly names: LayerSpecification[];
}

export function buildStyle(choice: StyleChoice, assetsUrl: string): StyleSpecification {
  const theme = mapThemeOf(choice.base);
  // First, so that every colour read for the map from here on is this base map's.
  lookOfMap(theme);
  const { sources, ground, lines, names } = baseMapLayers(choice);
  // The ground raised in 3D is shaded too, whether or not the relief layer is on: without
  // shadows, raised ground reads as flat (ADR-0106). A town's map has no shading (ADR-0137); the
  // tactical map always has it, as a military map shows the ground's shape (ADR-0141).
  const shaded =
    (choice.relief || choice.threeD || choice.base === 'tactical') && choice.base !== 'urban';
  const relief = shaded ? reliefShading(theme, choice.threeD) : null;
  // In 3D the urban map raises its buildings and leaves the ground flat: raised ground took a
  // phone more memory than it had, with the buildings on it, and a town's streets read as well
  // without it (ADR-0163).
  const raisedGround = choice.threeD && choice.base !== 'urban';
  // Labels over photographs read best light on dark.
  const sprite = choice.base === 'aerial' ? 'dark' : 'light';
  return {
    version: 8,
    glyphs: `${assetsUrl}fonts/{fontstack}/{range}.pbf`,
    sprite: `${assetsUrl}sprites/${sprite}`,
    sources: {
      ...sources,
      // On every map, as the services that read them (services/ServicesLayer.svelte).
      [AID_SOURCE]: aidPointsSource(),
      ...(relief ? { [RELIEF_SOURCE]: relief.source } : {}),
      ...(raisedGround ? { [GROUND_SOURCE]: elevationSource() } : {}),
      ...(choice.slope ? { [SLOPE_SOURCE]: slopeSource() } : {}),
    },
    layers: [
      ...ground,
      ...(relief ? [relief.layer] : []),
      ...(choice.slope ? [slopeLayer()] : []),
      ...lines,
      ...(choice.declutter ? names.filter(isPlaceName) : names),
    ],
    ...(raisedGround ? { terrain: { source: GROUND_SOURCE }, sky: groundSky() } : {}),
  };
}

/** The names of towns, districts, regions and countries: what a decluttered map keeps (ADR-0151). */
function isPlaceName(layer: LayerSpecification): boolean {
  return layer.id.startsWith('places_');
}

/** The slopes, worked out from the elevation tiles (slope.ts). */
function slopeSource(): SourceSpecification {
  return {
    type: 'raster',
    tiles: [slopeTileUrl()],
    tileSize: TERRAIN_TILE_SIZE,
    minzoom: SLOPE_MIN_ZOOM,
    maxzoom: SLOPE_MAX_ZOOM,
    attribution: TERRAIN_ATTRIBUTION,
  };
}

/** Over the ground and its shading, under the lines and names; from a district's zoom. */
function slopeLayer(): LayerSpecification {
  return { id: 'slope', type: 'raster', source: SLOPE_SOURCE, minzoom: SLOPE_MIN_ZOOM };
}

/** The elevation tiles (tiles/sources.ts), as MapLibre reads them. */
function elevationSource(): SourceSpecification {
  return {
    type: 'raster-dem',
    tiles: [tileUrlTemplate('terrain')],
    encoding: 'terrarium',
    tileSize: TERRAIN_TILE_SIZE,
    maxzoom: TERRAIN_MAX_ZOOM,
    attribution: TERRAIN_ATTRIBUTION,
  };
}

function baseMapLayers({ base, lang, threeD }: StyleChoice): BaseMapLayers {
  // Every style has the vector base map, which the services read (services/ServicesLayer.svelte).
  const basemap: SourceSpecification = {
    type: 'vector',
    tiles: [tileUrlTemplate('basemap')],
    maxzoom: BASEMAP_MAX_ZOOM,
    attribution: OSM_ATTRIBUTION,
  };
  if (base === 'tactical') {
    const look = TACTICAL_LOOK;
    const { ground, names } = protomapsLayers(tacticalFlavor(), lang);
    return {
      sources: {
        [BASEMAP_SOURCE]: basemap,
        [BUILDINGS_SOURCE]: buildingsSource(),
        [CONTOURS_SOURCE]: contourSource(),
        [NAMES_SOURCE]: ignSource(),
        [LANDMARKS_SOURCE]: landmarksSource(),
      },
      // Woods dotted as cover, water and the ways off the streets as on the topographic map in
      // the tactical map's inks; buildings and railways as a military map draws them.
      ground: walkersGround(ground, {
        woods: look.images.woods,
        streams: look.streams,
        pedestrian: look.pedestrian,
        trails: look.trails,
      }).map(tacticalGround),
      lines: [...contourLayers(), powerLineLayer()],
      // The arrows first among the names: any name has the place before them.
      names: [
        flowLayer(NAMES_SOURCE, look.images.flow),
        ...landmarkMarks(),
        hutLayer(BASEMAP_SOURCE, lang, look.huts),
        // No points of interest of the base map: shops and museums are no use in an operation;
        // the public services that are, the app draws itself (services/, ADR-0153).
        ...tacticalNames([
          ...terrainNameLayers(),
          peakLayer(),
          ...names.filter((layer) => layer.id !== 'pois'),
        ]),
      ],
    };
  }
  if (base === 'urban') {
    const all = protomapsLayers(urbanFlavor(), lang);
    const { ground, names } = urbanLayers(all.ground, all.names);
    // Footpaths and steps as on the topographic map: the ways on foot between streets; and the
    // streams, those that run dry in dashes and dots: a dry riverbed in a town floods at once.
    const walked = ground.flatMap((layer) => {
      if (layer.id === 'roads_other') {
        return trailLayers(BASEMAP_SOURCE, layer, URBAN_PEDESTRIAN, TOPO_TRAILS);
      }
      if (layer.id === 'water_river') return streamLayers(BASEMAP_SOURCE, URBAN_STREAMS);
      return layer.id === 'water_stream' ? [] : [layer];
    });
    return {
      sources: {
        [BASEMAP_SOURCE]: basemap,
        [BUILDINGS_SOURCE]: buildingsSource(),
        [NAMES_SOURCE]: ignSource(),
        [LANDMARKS_SOURCE]: landmarksSource(),
      },
      ground: walked,
      lines: [careHomeLayer(), powerLineLayer(), ...(threeD ? [urbanRaisedBuildings()] : [])],
      names: [
        houseNumberLayer(NAMES_SOURCE, URBAN_HOUSE_NUMBER),
        ...landmarkMarks(),
        careHomeNameLayer(),
        ...names,
      ],
    };
  }
  if (base === 'topo') {
    const flavor = topoFlavor();
    const { ground, names } = protomapsLayers(flavor, lang);
    return {
      sources: {
        [BASEMAP_SOURCE]: basemap,
        [BUILDINGS_SOURCE]: buildingsSource(),
        [CONTOURS_SOURCE]: contourSource(),
        [NAMES_SOURCE]: ignSource(),
        [LANDMARKS_SOURCE]: landmarksSource(),
      },
      ground: walkersGround(ground, {
        woods: TREES_IMAGE,
        streams: TOPO_STREAMS,
        pedestrian: TOPO_PEDESTRIAN,
        trails: TOPO_TRAILS,
      }),
      lines: [...contourLayers(), powerLineLayer()],
      names: [
        ...landmarkMarks(),
        ...terrainNameLayers(),
        peakLayer(),
        hutLayer(BASEMAP_SOURCE, lang, TOPO_HUTS),
        ...topoNames(names),
      ],
    };
  }
  const ortho: SourceSpecification = {
    type: 'raster',
    tiles: [tileUrlTemplate('ortho')],
    tileSize: 256,
    maxzoom: ORTHO_MAX_ZOOM,
    attribution: ORTHO_ATTRIBUTION,
  };
  return {
    sources: { [ORTHO_SOURCE]: ortho, [BASEMAP_SOURCE]: basemap },
    ground: [{ id: ORTHO_SOURCE, type: 'raster', source: ORTHO_SOURCE }],
    lines: [],
    names: layers(BASEMAP_SOURCE, namedFlavor('dark'), { lang, labelsOnly: true }),
  };
}

/** The contour lines, worked out from the elevation tiles (contours.ts). */
function contourSource(): SourceSpecification {
  return {
    type: 'vector',
    tiles: [contourTileUrl()],
    minzoom: CONTOURS_MIN_ZOOM,
    maxzoom: CONTOURS_MAX_ZOOM,
    attribution: TERRAIN_ATTRIBUTION,
  };
}

/**
 * IGN's vector map of Spain: the names of the terrain, the way streams flow and the official house
 * numbers, read a zoom deeper than the OpenStreetMap map (ADR-0139, ADR-0140).
 */
function ignSource(): SourceSpecification {
  return {
    type: 'vector',
    tiles: [tileUrlTemplate('ign-names')],
    maxzoom: IGN_MAX_ZOOM,
    attribution: NAMES_ATTRIBUTION,
  };
}

/** How a map draws the ground off the streets (trails.ts): its inks for each thing. */
interface WalkersLook {
  /** The image over the woods. */
  readonly woods: string;
  readonly streams: StreamLook;
  readonly pedestrian: PedestrianLook;
  readonly trails: TrailLook;
}

/**
 * The ground as a walker reads it (trails.ts, ADR-0136), on the topographic and tactical maps:
 * a pattern over the woods, streams and tracks and footpaths each in their own look, in place of
 * the base map's.
 */
function walkersGround(
  ground: readonly LayerSpecification[],
  look: WalkersLook,
): LayerSpecification[] {
  return ground.flatMap((layer) => {
    if (layer.id === 'landuse_park') return [layer, woodsLayer(BASEMAP_SOURCE, look.woods)];
    if (layer.id === 'water_river') return streamLayers(BASEMAP_SOURCE, look.streams);
    if (layer.id === 'water_stream') return [];
    if (layer.id === 'roads_other') {
      return trailLayers(BASEMAP_SOURCE, layer, look.pedestrian, look.trails);
    }
    return [layer];
  });
}

/**
 * The Protomaps map in a palette, split where its names begin, its buildings read from the
 * buildings archive (buildings.ts).
 */
function protomapsLayers(flavor: Flavor, lang: string): Omit<BaseMapLayers, 'sources'> {
  const all = layers(BASEMAP_SOURCE, flavor, { lang });
  const firstName = all.findIndex((layer) => layer.type === 'symbol');
  const at = firstName === -1 ? all.length : firstName;
  return { ground: withBuildings(all.slice(0, at)), lines: [], names: all.slice(at) };
}

/**
 * The sky over the raised ground, with a haze that thickens towards the horizon: the depth that
 * makes far ridges read as far.
 */
function groundSky(): SkySpecification {
  return {
    'sky-color': themeColor('map-sky'),
    'horizon-color': themeColor('map-horizon'),
    'fog-color': themeColor('map-horizon'),
    'sky-horizon-blend': 0.6,
    'horizon-fog-blend': 0.6,
    'fog-ground-blend': 0.75,
    'atmosphere-blend': 0,
  };
}

/** How deep the relief is shaded on each look: less on sand than on the light map. */
const RELIEF_STRENGTH: Readonly<Record<MapTheme, number>> = { light: 0.45, coyote: 0.35 };

/**
 * Shading of the terrain from the elevation tiles (tiles/sources.ts). Over raised ground it is
 * deeper, and lit from the north-west of the land rather than of the screen, so shadows stay on
 * the slopes that cast them as the view turns.
 */
function reliefShading(
  theme: MapTheme,
  threeD: boolean,
): {
  source: SourceSpecification;
  layer: HillshadeLayerSpecification;
} {
  return {
    source: elevationSource(),
    layer: {
      id: 'relief',
      type: 'hillshade',
      source: RELIEF_SOURCE,
      paint: {
        'hillshade-exaggeration': RELIEF_STRENGTH[theme] + (threeD ? 0.2 : 0),
        'hillshade-shadow-color': themeColor('map-relief'),
        'hillshade-highlight-color': themeColor('map-relief-light'),
        'hillshade-illumination-anchor': threeD ? 'map' : 'viewport',
      },
    },
  };
}
