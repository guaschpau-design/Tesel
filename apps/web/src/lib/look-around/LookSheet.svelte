<!-- What a tap on the camera view opens (ADR-0171): who or what it is, how far, about how long on
     foot, and for a member when they last told where they were; and one button, to be guided
     there. -->
<script lang="ts">
  import { formatAgo, formatDistance } from '../format.ts';
  import type { Locale, Translate } from '../i18n/index.ts';
  import { walkDuration, walkingMinutes } from '../terrain/walking.ts';
  import Pictogram from '../ui/Pictogram.svelte';
  import type { LookItem } from './look-items.ts';

  interface Props {
    t: Translate;
    locale: Locale;
    item: Exclude<LookItem, { kind: 'guide' }>;
    metres: number;
    /** How much higher it is than this device, in metres, if known. */
    rise: number | null;
    /** Now, in seconds since the epoch. */
    now: number;
    onguide: () => void;
    onclose: () => void;
  }

  let { t, locale, item, metres, rise, now, onguide, onclose }: Props = $props();

  const name = $derived(item.label || t('mapPoint'));
  const walk = $derived(
    walkingMinutes(metres, { up: Math.max(0, rise ?? 0), down: Math.max(0, -(rise ?? 0)) }),
  );
</script>

<section class="sheet" aria-label={name}>
  <header>
    <div>
      <h2>{name}</h2>
      <p>
        {formatDistance(metres, locale)} · {t('walkOnFoot', { duration: walkDuration(t, walk) })}
      </p>
      {#if item.kind === 'member'}
        <p class="when">{t('lookAroundSince', { ago: formatAgo(item.time, locale, now) })}</p>
      {/if}
    </div>
    <button class="close" aria-label={t('close')} onclick={onclose}>
      <Pictogram name="close" size={22} />
    </button>
  </header>
  <button class="guide" onclick={onguide}>{t('lookAroundGuide', { name })}</button>
</section>

<style>
  .sheet {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1.25rem 1.25rem calc(1.5rem + env(safe-area-inset-bottom));
    border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;
    background: var(--surface);
    box-shadow: var(--shadow-sheet);
    color: var(--fg);
  }

  header {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
  }

  header div {
    flex: 1;
  }

  h2 {
    margin: 0;
    font-size: var(--text-title);
  }

  p {
    margin: 0.2rem 0 0;
  }

  .when {
    color: var(--muted);
    font-size: var(--text-secondary);
  }

  .close {
    width: var(--control-size);
    height: var(--control-size);
    border: 0;
    background: none;
    color: var(--muted);
  }

  .guide {
    min-height: 3.25rem;
    border: 0;
    border-radius: var(--radius-card);
    background: var(--ink);
    color: #fff;
    font: inherit;
    font-weight: 700;
  }
</style>
