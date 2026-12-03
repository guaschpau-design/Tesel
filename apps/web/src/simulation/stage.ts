// Plays a show on the simulated world (ADR-0169): its members announce themselves, walk the
// streets and do what each moment says, when it says. The stage's clock runs only while the show
// plays, so a pause holds everything; the presenter moves on to the next moment when they wish,
// and whatever the one they leave had still to happen, happens at once. A show can open at any
// moment: the ones before it are then played as already past.

import { distanceMeters } from '@tesel/core';
import type { LatLon, NodeId } from '@tesel/protocol';
import {
  ScenarioPerformer,
  WALKING_SPEED,
  type PlannedAction,
  type WalkNetwork,
} from '@tesel/scenario';

import type { Moment, Show, ShowAction, ShowStep } from './show.ts';
import { Walker } from './walker.ts';
import type { SimulatedWorld } from './world/world.ts';

/** Seconds of the show between the positions each member reports while moving. */
const POSITION_EVERY_S = 5;
/** Metres a member must have moved for a new position to be worth reporting. */
const MOVED_M = 3;
/** Seconds between the end of a past moment and the start of the next, as history tells them. */
const PAST_PAUSE_S = 30;

export interface StageOptions {
  readonly show: Show;
  readonly world: SimulatedWorld;
  /** The node of whoever watches, whom the show's teams and tasks may name by alias. */
  readonly viewer: NodeId;
  /** The streets the members keep to; null where the map gave none, and they go straight. */
  readonly streets: WalkNetwork | null;
  /** The time, in seconds since the epoch. */
  readonly now: () => number;
}

/** Something due at a point of the stage's clock. */
interface Due {
  readonly at: number;
  readonly run: () => Promise<void> | void;
}

export class Stage {
  readonly #show: Show;
  readonly #world: SimulatedWorld;
  readonly #streets: WalkNetwork | null;
  readonly #now: () => number;
  readonly #performer: ScenarioPerformer;
  readonly #walkers: ReadonlyMap<string, Walker>;
  /** Where each member was when they last reported a position. */
  readonly #reported = new Map<string, LatLon>();
  /** Seconds the show has played. */
  #clock = 0;
  /** Seconds behind the present that events are stamped, while a past moment is played. */
  #ago = 0;
  #moment = 0;
  /** When the moment under way started, on the stage's clock. */
  #momentStart = 0;
  /** How many steps of the moment under way have happened. */
  #done = 0;
  #positionsDue = POSITION_EVERY_S;
  /** The time the last step of a moment was stamped with. */
  #lastStamp = 0;
  /** What was asked to happen later (`later`), soonest first. */
  #waiting: Due[] = [];
  /** Whether the show plays: not until it has begun (`begin`), nor while it is paused. */
  playing = false;

  constructor(options: StageOptions) {
    this.#show = options.show;
    this.#world = options.world;
    this.#streets = options.streets;
    this.#now = options.now;
    const { viewer, members } = options.show;
    this.#walkers = new Map(members.map((member) => [member.alias, new Walker(member.at)]));
    this.#performer = new ScenarioPerformer(
      new Map([
        [viewer.alias, options.viewer],
        ...members.map(
          (member) => [member.alias, this.#world.identityOf(member.alias).nodeId] as const,
        ),
      ]),
    );
  }

  /** Which moment is under way, from 0. */
  get moment(): number {
    return this.#moment;
  }

  /** Whether everything the moment under way holds has happened. */
  get momentOver(): boolean {
    return this.#done >= this.#current.steps.length;
  }

  /** Where a member is now. */
  whereIs(alias: string): LatLon {
    return this.#walker(alias).at(this.#clock);
  }

  /**
   * Opens the show at moment `start`: everyone joins the group, and the moments before it are
   * played as past, each as long ago as it would have been. The moment itself waits for `begin`:
   * the network stays up meanwhile, so that the app can read all of it from the server first.
   */
  async open(start: number): Promise<void> {
    const first = Math.min(Math.max(0, start), this.#show.moments.length - 1);
    const past = this.#show.moments.slice(0, first);
    let ago = past.reduce((sum, moment) => sum + lengthOf(moment) + PAST_PAUSE_S, 0);
    this.#ago = ago;
    for (const member of this.#show.members) {
      const { alias, profile, battery, equipment } = member;
      await this.#perform(alias, { type: 'announce', role: member.role ?? 'member' }, this.time);
      const state = { type: 'state', profile, status: 'active', battery, equipment } as const;
      await this.#perform(alias, state, this.time);
    }
    await this.#reportPositions(true);
    for (const [index, moment] of past.entries()) {
      this.#moment = index;
      this.#done = 0;
      await this.#finishMoment(ago);
      ago -= lengthOf(moment) + PAST_PAUSE_S;
    }
    this.#ago = 0;
    this.#moment = first;
    this.#done = 0;
  }

  /** The moment the show was opened at begins, and the show plays. */
  begin(): void {
    this.#begin(this.#moment);
    this.playing = true;
  }

  /** The show plays on for `seconds`, unless it is paused. */
  async tick(seconds: number): Promise<void> {
    if (!this.playing) return;
    const until = this.#clock + seconds;
    for (let due = this.#nextDue(until); due !== null; due = this.#nextDue(until)) {
      this.#clock = Math.max(this.#clock, due.at);
      await due.run();
    }
    this.#clock = until;
    if (this.#clock >= this.#positionsDue) {
      this.#positionsDue = this.#clock + POSITION_EVERY_S;
      await this.#reportPositions(false);
    }
  }

  /** Moves on to the next moment, if there is one: what is left of this one happens at once. */
  async next(): Promise<void> {
    if (this.#moment >= this.#show.moments.length - 1) return;
    await this.#finishMoment(0);
    this.#begin(this.#moment + 1);
  }

  /** Runs `run` once the show has played `seconds` more: a pause holds it too. */
  later(seconds: number, run: () => Promise<void> | void): void {
    this.#waiting = [...this.#waiting, { at: this.#clock + seconds, run }].sort(
      (a, b) => a.at - b.at,
    );
  }

  /** The time events are stamped with, in whole seconds since the epoch. */
  get time(): number {
    return Math.floor(this.#now() - this.#ago);
  }

  get #current(): Moment {
    const moment = this.#show.moments[this.#moment];
    if (moment === undefined) throw new Error(`no moment ${String(this.#moment)}`);
    return moment;
  }

  #begin(moment: number): void {
    this.#moment = moment;
    this.#momentStart = this.#clock;
    this.#done = 0;
    this.#world.networkUp = this.#current.network === 'up';
  }

  /** What is due soonest, up to `until` on the stage's clock: a step of the moment, or a wait. */
  #nextDue(until: number): Due | null {
    const step = this.#current.steps[this.#done];
    const stepAt = step === undefined ? Infinity : this.#momentStart + step.at;
    const waiting = this.#waiting[0];
    const waitingAt = waiting?.at ?? Infinity;
    if (Math.min(stepAt, waitingAt) > until) return null;
    if (step !== undefined && stepAt <= waitingAt) {
      this.#done += 1;
      return { at: stepAt, run: () => this.#take(step) };
    }
    this.#waiting = this.#waiting.slice(1);
    return waiting ?? null;
  }

  /**
   * Everything the moment under way still holds happens at once, and everyone is where they were
   * going. A past moment started `ago` seconds before now, and each step is stamped as it fell
   * in it.
   */
  async #finishMoment(ago: number): Promise<void> {
    const steps = this.#current.steps.slice(this.#done);
    this.#done = this.#current.steps.length;
    for (const step of steps) {
      this.#ago = Math.max(0, ago - step.at);
      await this.#take(step);
    }
    for (const walker of this.#walkers.values()) walker.arrive(this.#clock);
    await this.#reportPositions(true);
  }

  /** One step of a moment. */
  async #take({ by, action }: ShowStep): Promise<void> {
    if (action.type !== 'go') {
      await this.#perform(by, this.#placed(by, action), this.#stamp());
      return;
    }
    const walker = this.#walker(by);
    const way = this.#streets?.way(walker.at(this.#clock), action.to) ?? [action.to];
    walker.go(way, this.#clock, action.speed ?? WALKING_SPEED);
  }

  /**
   * An action as it is sent: an SOS or a report from where its member is now, and a marker or the
   * place of a task on the nearest street, as a closed road or a door to knock on are.
   */
  #placed(by: string, action: Exclude<ShowAction, { type: 'go' }>): PlannedAction {
    const onStreet = (at: LatLon) => this.#streets?.snap(at) ?? at;
    switch (action.type) {
      case 'sos':
      case 'report':
        return { ...action, where: this.whereIs(by) };
      case 'marker':
        return { ...action, where: onStreet(action.where) };
      case 'task':
        return action.place?.kind === 'point'
          ? { ...action, place: { kind: 'point', at: onStreet(action.place.at) } }
          : action;
      case 'chat':
      case 'shape':
      case 'ack':
      case 'cancel-sos':
      case 'state':
      case 'team':
      case 'task-status':
      case 'roll-call':
      case 'sweep':
        return action;
    }
  }

  /** Each member who has moved since their last position reports a new one; `all`, everyone. */
  async #reportPositions(all: boolean): Promise<void> {
    for (const { alias } of this.#show.members) {
      const walker = this.#walker(alias);
      const where = walker.at(this.#clock);
      const last = this.#reported.get(alias);
      if (!all && last !== undefined && distanceMeters(last, where) < MOVED_M) continue;
      this.#reported.set(alias, where);
      const position = { type: 'position', where, ...walker.motion(this.#clock) } as const;
      await this.#perform(alias, position, this.time);
    }
  }

  /** A member sends what an action is, stamped `time`. */
  async #perform(by: string, action: PlannedAction, time: number): Promise<void> {
    const actor = { alias: by, publicKey: this.#world.identityOf(by).publicKey };
    await this.#performer.perform({ at: this.#clock, by, action }, actor, (draft) =>
      Promise.resolve(this.#world.publish(by, draft, time)),
    );
  }

  /**
   * The time for a step of a moment, a second at least after the step before: the app tells in
   * what order things were said by their times, and steps that happen at once, as when the
   * presenter moves on, would otherwise share one.
   */
  #stamp(): number {
    this.#lastStamp = Math.max(this.time, this.#lastStamp + 1);
    return this.#lastStamp;
  }

  #walker(alias: string): Walker {
    const walker = this.#walkers.get(alias);
    if (walker === undefined) throw new Error(`no member ${alias}`);
    return walker;
  }
}

/** Seconds a moment's steps take. */
function lengthOf(moment: Moment): number {
  return Math.max(0, ...moment.steps.map((step) => step.at));
}
