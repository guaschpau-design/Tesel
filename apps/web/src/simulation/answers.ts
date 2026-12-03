// What the simulated members do in answer to whoever watches, so that the app's own buttons do
// something on the simulated group too: every one of them answers a roll call, a few seconds
// apart, and the one nearest to an SOS of the viewer acknowledges it.

import { distanceMeters } from '@tesel/core';
import type { EventRef, TeselEvent } from '@tesel/protocol';

import type { Show } from './show.ts';
import type { Stage } from './stage.ts';
import type { SimulatedWorld } from './world/world.ts';

/** Seconds until the first member answers a roll call, and between one answer and the next. */
const FIRST_ANSWER_S = 2;
const BETWEEN_ANSWERS_S = 1.5;
/** Seconds the nearest member takes to acknowledge an SOS. */
const SOS_ANSWER_S = 4;

/** From now on, the members of `show` answer what the app's device sends. */
export function answerTheViewer(show: Show, world: SimulatedWorld, stage: Stage): void {
  const acknowledge = (alias: string, target: EventRef) => {
    world.publish(alias, (header) => ({ ...header, type: 'ack', target }), stage.time);
  };
  world.onAppEvent((event: TeselEvent) => {
    const target = { origin: event.origin, seq: event.seq };
    if (event.type === 'roll-call') {
      show.members.forEach(({ alias }, index) => {
        stage.later(FIRST_ANSWER_S + index * BETWEEN_ANSWERS_S, () => {
          acknowledge(alias, target);
        });
      });
    }
    if (event.type === 'sos') {
      const [nearest] = show.members
        .map(({ alias }) => ({ alias, meters: distanceMeters(stage.whereIs(alias), event) }))
        .sort((one, other) => one.meters - other.meters);
      if (nearest === undefined) return;
      stage.later(SOS_ANSWER_S, () => {
        acknowledge(nearest.alias, target);
      });
    }
  });
}
