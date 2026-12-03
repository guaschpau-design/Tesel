// An orange warning for rain in Torredembarra, the town of Tesel's first pilot: the town's team
// (local police, civil protection volunteers and the works brigade) closes an underpass, watches
// a stream and warns a care home; the mobile network fails and the mesh carries on; a volunteer
// calls for help; the low streets by the sea are warned door to door; the network comes back.
// Nothing dramatic happens: it is a warning handled well. Places are the town's own, from
// OpenStreetMap; the people are made up. The team writes in Spanish, or in English.

import { offsetMeters } from '@tesel/core';
import { SymbolCode, type LatLon } from '@tesel/protocol';

import type { Locale } from '../../lib/i18n/index.ts';
import type { Moment, Show, ShowMember, ShowStep } from '../show.ts';
import { WORDS } from './torredembarra-rain-words.ts';

/** Where things are. */
const TOWN_HALL: LatLon = { lat: 41.14607, lon: 1.39603 };
const HEALTH_CENTRE: LatLon = { lat: 41.14258, lon: 1.39569 };
const WEST_AVENUE: LatLon = { lat: 41.1437, lon: 1.3935 };
const CIVIC_CENTRE: LatLon = { lat: 41.14312, lon: 1.40074 };
const SQUARE: LatLon = { lat: 41.14474, lon: 1.3965 };
/** The road under the railway, at Carrer del Pont. */
const UNDERPASS: LatLon = { lat: 41.1409, lon: 1.3963 };
/** Where the N-340a crosses the stream la Rasa, at el Pontet. */
const STREAM_CROSSING: LatLon = { lat: 41.14097, lon: 1.3862 };
const CARE_HOME: LatLon = { lat: 41.14415, lon: 1.4015 };
const MIRAMAR: LatLon = { lat: 41.14206, lon: 1.40164 };
/** The low streets by the sea, south of the railway. */
const MARTINETA: LatLon = { lat: 41.14118, lon: 1.40164 };
const MARTINETA_END: LatLon = { lat: 41.1406, lon: 1.4023 };
const DUES_AIGUES: LatLon = { lat: 41.14091, lon: 1.40302 };
const DUES_AIGUES_END: LatLon = { lat: 41.1405, lon: 1.4036 };
const SEAFRONT: LatLon = { lat: 41.14125, lon: 1.39999 };

/** Metres per second: a patrol car in town and on the road out of it, a van, and a brisk walk. */
const BY_CAR = 9;
const BY_ROAD = 12;
const BY_VAN = 6;
const IN_A_HURRY = 2.5;

const MEMBERS: readonly ShowMember[] = [
  member('Marta', SQUARE, 'civil-protection', ['radio', 'first-aid'], 88, true),
  member('Jordi', HEALTH_CENTRE, 'police', ['vehicle', 'radio', 'light'], 76),
  member('Sílvia', beside(HEALTH_CENTRE), 'police', ['vehicle', 'first-aid'], 81),
  member('Carles', WEST_AVENUE, 'police', ['vehicle', 'radio', 'light'], 69),
  member('Raül', beside(WEST_AVENUE), 'police', ['vehicle', 'defibrillator'], 93),
  member('Núria', CIVIC_CENTRE, 'volunteer', ['vehicle', 'first-aid', 'blankets'], 72),
  member('Marc', beside(CIVIC_CENTRE), 'volunteer', ['light', 'water'], 64),
  member('Laia', beside(CIVIC_CENTRE, -1), 'volunteer', ['first-aid', 'light'], 85),
  member('Anna', MARTINETA, 'volunteer', ['light', 'water'], 58),
  member('Pol', SEAFRONT, 'volunteer', ['first-aid', 'rope'], 79),
  member('Pep', beside(SQUARE), 'other', ['vehicle', 'light'], 90),
  member('Toni', beside(SQUARE, -1), 'other', ['rope', 'light'], 67),
];

/** A few steps from a place, to one side or the other: where a companion stands. */
function beside(place: LatLon, side = 1): LatLon {
  return offsetMeters(place, 14 * side, 22 * side);
}

function member(
  alias: string,
  at: LatLon,
  profile: ShowMember['profile'],
  equipment: ShowMember['equipment'],
  battery: number,
  coordinates = false,
): ShowMember {
  return { alias, at, profile, equipment, battery, ...(coordinates && { role: 'coordinator' }) };
}

/** A line of the team's chat. */
function says(at: number, by: string, text: string): ShowStep {
  return { at, by, action: { type: 'chat', text } };
}

/** A task Marta gives someone, at a place. */
function gives(at: number, id: string, text: string, assignee: string, where: LatLon): ShowStep {
  const place = { kind: 'point', at: where } as const;
  return { at, by: 'Marta', action: { type: 'task', id, text, assignee, place } };
}

function sets(at: number, by: string, of: string, status: 'in-progress' | 'done'): ShowStep {
  return { at, by, action: { type: 'task-status', of, status } };
}

function goes(at: number, by: string, to: LatLon, speed?: number): ShowStep {
  return { at, by, action: { type: 'go', to, ...(speed !== undefined && { speed }) } };
}

/** A team Marta forms, of the members of one profile. */
function forms(
  at: number,
  id: string,
  name: string,
  colour: 'blue' | 'orange' | 'teal',
  profile: ShowMember['profile'],
): ShowStep {
  const members = MEMBERS.filter((one) => one.profile === profile).map(({ alias }) => alias);
  return { at, by: 'Marta', action: { type: 'team', id, name, colour, members } };
}

export function torredembarraRain(locale: Locale): Show {
  const words = WORDS[locale];
  const { calm, organise, networkDown, sos, warn, report } = words;
  const moments: readonly Moment[] = [
    {
      title: calm.title,
      caption: calm.caption,
      network: 'up',
      steps: [
        says(2, 'Marta', calm.warning),
        forms(4, 'police', words.police, 'blue', 'police'),
        forms(5, 'volunteers', words.volunteers, 'orange', 'volunteer'),
        forms(6, 'brigade', words.brigade, 'teal', 'other'),
        {
          at: 8,
          by: 'Marta',
          action: {
            type: 'marker',
            id: 'post',
            symbol: SymbolCode.COMMAND_POST,
            label: words.post,
            where: TOWN_HALL,
          },
        },
        says(10, 'Jordi', calm.police),
        says(14, 'Núria', calm.volunteers),
        says(18, 'Pep', calm.brigade),
      ],
    },
    {
      title: organise.title,
      caption: organise.caption,
      network: 'up',
      steps: [
        gives(1, 'underpass', organise.underpass, 'Jordi', UNDERPASS),
        gives(3, 'stream', organise.stream, 'Carles', STREAM_CROSSING),
        gives(5, 'care-home', organise.careHome, 'Laia', CARE_HOME),
        gives(7, 'drains', organise.drains, 'Pep', MIRAMAR),
        sets(8, 'Jordi', 'underpass', 'in-progress'),
        goes(8, 'Jordi', UNDERPASS, BY_CAR),
        goes(8, 'Sílvia', UNDERPASS, BY_CAR),
        sets(9, 'Carles', 'stream', 'in-progress'),
        goes(9, 'Carles', STREAM_CROSSING, BY_ROAD),
        goes(9, 'Raül', STREAM_CROSSING, BY_ROAD),
        sets(10, 'Laia', 'care-home', 'in-progress'),
        goes(10, 'Laia', CARE_HOME, IN_A_HURRY),
        sets(11, 'Pep', 'drains', 'in-progress'),
        goes(11, 'Pep', MIRAMAR, BY_VAN),
        goes(11, 'Toni', MIRAMAR, BY_VAN),
        says(20, 'Marta', organise.shared),
        {
          at: 42,
          by: 'Jordi',
          action: {
            type: 'marker',
            id: 'closed',
            symbol: SymbolCode.BLOCKED_ROAD,
            label: organise.closed,
            where: UNDERPASS,
          },
        },
        sets(43, 'Jordi', 'underpass', 'done'),
        says(44, 'Jordi', organise.underpassDone),
        sets(60, 'Laia', 'care-home', 'done'),
        says(61, 'Laia', organise.careHomeDone),
      ],
    },
    {
      title: networkDown.title,
      caption: networkDown.caption,
      network: 'down',
      steps: [
        says(3, 'Marta', networkDown.onTheMesh),
        { at: 6, by: 'Marta', action: { type: 'roll-call', id: 'all-well' } },
        ...MEMBERS.slice(1).map(({ alias }, index): ShowStep => ({
          at: 9 + index * 1.5,
          by: alias,
          action: { type: 'ack', of: 'all-well' },
        })),
        goes(12, 'Núria', MARTINETA, BY_VAN),
        goes(12, 'Marc', DUES_AIGUES, BY_VAN),
        {
          at: 30,
          by: 'Carles',
          action: {
            type: 'marker',
            id: 'stream-up',
            symbol: SymbolCode.FLOOD,
            label: networkDown.streamUp,
            where: STREAM_CROSSING,
          },
        },
        says(31, 'Carles', networkDown.streamNews),
        sets(38, 'Pep', 'drains', 'done'),
        says(39, 'Pep', networkDown.drainsDone),
      ],
    },
    {
      title: sos.title,
      caption: sos.caption,
      network: 'down',
      steps: [
        { at: 2, by: 'Anna', action: { type: 'sos', id: 'fall', kind: 'medical', text: sos.call } },
        { at: 6, by: 'Pol', action: { type: 'ack', of: 'fall' } },
        says(7, 'Pol', sos.onMyWay),
        goes(7, 'Pol', MARTINETA, IN_A_HURRY),
        { at: 10, by: 'Núria', action: { type: 'ack', of: 'fall' } },
        says(60, 'Pol', sos.withHer),
        { at: 66, by: 'Anna', action: { type: 'cancel-sos', of: 'fall' } },
      ],
    },
    {
      title: warn.title,
      caption: warn.caption,
      network: 'down',
      steps: [
        gives(1, 'martineta', warn.martineta, 'Núria', MARTINETA),
        gives(3, 'dues-aigues', warn.duesAigues, 'Marc', DUES_AIGUES),
        gives(5, 'seafront', warn.seafront, 'Pol', SEAFRONT),
        sets(6, 'Núria', 'martineta', 'in-progress'),
        goes(6, 'Núria', MARTINETA_END),
        sets(7, 'Marc', 'dues-aigues', 'in-progress'),
        goes(7, 'Marc', DUES_AIGUES_END),
        sets(9, 'Pol', 'seafront', 'in-progress'),
        goes(9, 'Pol', SEAFRONT),
        sets(40, 'Núria', 'martineta', 'done'),
        says(41, 'Núria', warn.martinetaDone),
        sets(55, 'Marc', 'dues-aigues', 'done'),
        says(56, 'Marc', warn.duesAiguesDone),
      ],
    },
    {
      title: report.title,
      caption: report.caption,
      network: 'up',
      steps: [
        says(3, 'Marta', report.back),
        sets(8, 'Pol', 'seafront', 'done'),
        says(9, 'Pol', report.seafrontDone),
        says(14, 'Marta', report.over),
      ],
    },
  ];
  return {
    group: words.group,
    viewer: { alias: words.viewer, at: TOWN_HALL },
    node: 'Tesel N-0001',
    reach: 1100,
    members: MEMBERS,
    moments,
  };
}
