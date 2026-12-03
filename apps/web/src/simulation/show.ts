// A show: an operation staged for a presentation (ADR-0169), as data. Its members start somewhere
// and its story is told in moments, each with what the members do and when: what a scenario's
// members do (@tesel/scenario), and going somewhere, along the streets. The stage plays it
// (stage.ts), one moment at a time, as the presenter moves on.

import type { Equipment, LatLon, Profile, Role } from '@tesel/protocol';
import type { ScenarioAction } from '@tesel/scenario';

export interface ShowMember {
  readonly alias: string;
  /** Members are members unless they coordinate. */
  readonly role?: Role;
  /** Where the member is when the show starts. */
  readonly at: LatLon;
  /** What the member tells the group about themselves (protocol §3.14). */
  readonly profile: Profile;
  readonly equipment: readonly Equipment[];
  readonly battery: number;
}

/** What a member does at a point of a moment: an action of a scenario, or setting off somewhere. */
export type ShowAction =
  | ScenarioAction
  /** Goes to a place along the streets, at `speed` metres per second: on foot unless told. */
  | { readonly type: 'go'; readonly to: LatLon; readonly speed?: number };

export interface ShowStep {
  /** Seconds from the start of the moment. */
  readonly at: number;
  /** Alias of the member who acts. */
  readonly by: string;
  readonly action: ShowAction;
}

/** One beat of the story: what the presenter says it is, and what happens while it lasts. */
export interface Moment {
  /** A word or two, for the bar of moments. */
  readonly title: string;
  /** One sentence, read from across a room. */
  readonly caption: string;
  /** Whether the mobile network works while the moment lasts: it is cut, or back, as it starts. */
  readonly network: 'up' | 'down';
  readonly steps: readonly ShowStep[];
}

export interface Show {
  /** The name of the group the operation runs on. */
  readonly group: string;
  /** Whoever watches: the device the app runs on, which coordinates from a fixed place. */
  readonly viewer: { readonly alias: string; readonly at: LatLon };
  /** The name of the viewer's node, as the app shows it once linked. */
  readonly node: string;
  /** Metres round the viewer within which the show takes place: the streets read for it. */
  readonly reach: number;
  readonly members: readonly ShowMember[];
  readonly moments: readonly Moment[];
}
