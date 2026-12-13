<!-- The camera view's heading tape (ADR-0171): the degrees and the cardinal points slide by as the
     phone turns, the heading straight ahead in the middle, and a mark where the way guided, or a
     call for help, lies. -->
<script lang="ts">
  import type { Locale } from '../i18n/index.ts';
  import { COMPASS, formatBearing, TRUE_DEGREES } from '../format.ts';
  import { normalDegrees, turnDegrees } from './pose.ts';

  interface Props {
    locale: Locale;
    /** Where the camera points, degrees from true north. */
    heading: number;
    /** Where the marks lie, degrees from true north: the way guided, and a call for help. */
    guide: number | null;
    sos: number | null;
  }

  let { locale, heading, guide, sos }: Props = $props();

  /** Degrees either side of the middle the tape shows. */
  const SPAN = 50;

  /** The ticks every 15 degrees within the span: their place, from 0 to 1, and their words. */
  const ticks = $derived.by(() => {
    const first = Math.ceil((heading - SPAN) / 15) * 15;
    return Array.from({ length: Math.floor((SPAN * 2) / 15) + 1 }, (_, index) => {
      const degrees = normalDegrees(first + index * 15);
      const place = (turnDegrees(heading, degrees) + SPAN) / (SPAN * 2);
      const point = degrees % 45 === 0 ? COMPASS[locale][degrees / 45] : undefined;
      const text = point ?? (degrees % 30 === 0 ? String(degrees).padStart(3, '0') : null);
      return { degrees, place, text, major: point !== undefined };
    }).filter(({ place }) => place >= 0 && place <= 1);
  });

  /** A mark's place on the tape, or null off it. */
  function placeOf(bearing: number | null): number | null {
    if (bearing === null) return null;
    const place = (turnDegrees(heading, bearing) + SPAN) / (SPAN * 2);
    return place >= 0 && place <= 1 ? place : null;
  }

  const guidePlace = $derived(placeOf(guide));
  const sosPlace = $derived(placeOf(sos));
</script>

<div class="tape" role="img" aria-label={formatBearing(heading, locale, TRUE_DEGREES)}>
  {#each ticks as tick (tick.degrees)}
    <span class="tick" class:major={tick.major} style:left="{tick.place * 100}%">
      {#if tick.text !== null}<span class="text">{tick.text}</span>{/if}
    </span>
  {/each}
  <span class="heading">{String(Math.round(heading) % 360).padStart(3, '0')}°</span>
  <span class="middle"></span>
  {#if guidePlace !== null}<span class="guide" style:left="{guidePlace * 100}%"></span>{/if}
  {#if sosPlace !== null}<span class="sos" style:left="{sosPlace * 100}%"></span>{/if}
</div>

<style>
  .tape {
    position: relative;
    height: 4.25rem;
    overflow: hidden;
    color: rgb(255 255 255 / 80%);
    font-size: 0.75rem;
  }

  .tick {
    position: absolute;
    bottom: 0.5rem;
    width: 1px;
    height: 0.5rem;
    background: rgb(255 255 255 / 50%);
  }

  .tick.major {
    height: 0.75rem;
    background: #fff;
  }

  .text {
    position: absolute;
    bottom: 1rem;
    transform: translateX(-50%);
  }

  .major .text {
    color: #fff;
    font-weight: 600;
  }

  .heading {
    position: absolute;
    top: 0.5rem;
    left: 50%;
    padding: 0.1rem 0.5rem;
    border-radius: 0.4rem;
    background: #fff;
    color: #111;
    font-size: 1rem;
    font-weight: 700;
    transform: translateX(-50%);
  }

  .middle {
    position: absolute;
    bottom: 0;
    left: 50%;
    width: 2px;
    height: 1.4rem;
    background: #fff;
  }

  .guide,
  .sos {
    position: absolute;
    bottom: 0.25rem;
    transform: translateX(-50%);
  }

  .guide {
    border-top: 0.6rem solid var(--danger);
    border-right: 0.4rem solid transparent;
    border-left: 0.4rem solid transparent;
  }

  .sos {
    width: 0.7rem;
    height: 0.7rem;
    border: 2px solid #fff;
    border-radius: 50%;
    background: var(--danger);
  }
</style>
