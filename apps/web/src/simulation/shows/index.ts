import type { Locale } from '../../lib/i18n/index.ts';
import type { Show } from '../show.ts';
import { torredembarraRain } from './torredembarra-rain.ts';

/** The shows by the name an address asks for them with, each in the language it is asked in. */
export const SHOWS: ReadonlyMap<string, (locale: Locale) => Show> = new Map([
  ['torredembarra', torredembarraRain],
]);

/** The show an address with no name, or an unknown one, gets. */
export const DEFAULT_SHOW = torredembarraRain;
