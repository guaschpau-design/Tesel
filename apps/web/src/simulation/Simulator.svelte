<!-- The presentation simulator's screen (ADR-0169): the app, mounted on the simulated world, and
     under it the presenter's bar, which says in a sentence what the moment under way shows, lists
     the moments, cuts the mobile network and brings it back, pauses the show and moves it on. -->
<script lang="ts">
  import { onMount } from 'svelte';

  import App from '../App.svelte';
  import { translator, type Locale } from '../lib/i18n/index.ts';
  import { radio } from '../lib/radio/radio.svelte.ts';
  import Switch from '../lib/ui/Switch.svelte';
  import { setUp, type RunningShow } from './boot.ts';
  import type { Show } from './show.ts';

  interface Props {
    show: Show;
    locale: Locale;
    /** The moment to open the show at, from 0. */
    start: number;
  }

  let { show, locale, start }: Props = $props();

  /** Seconds between two steps of the stage's clock. */
  const TICK_S = 0.5;

  const t = $derived(translator(locale));
  let running: RunningShow | null = $state.raw(null);
  let failed = $state(false);
  // What the bar shows of the stage and the world, read again after each thing that changes them.
  let moment = $state(0);
  let momentOver = $state(false);
  let playing = $state(false);
  let networkUp = $state(true);

  function refresh(): void {
    if (running === null) return;
    moment = running.stage.moment;
    momentOver = running.stage.momentOver;
    playing = running.stage.playing;
    networkUp = running.world.networkUp;
  }

  onMount(() => {
    let stopped = false;
    let busy = false;
    setUp(show, locale, start)
      .then(async (set) => {
        if (stopped) return;
        running = set;
        refresh();
        // The device's node, linked from the start, as every member of a town's team carries one.
        void radio.connect();
        // The moment begins once the app has read the group from its server: until then the
        // network stays up, whatever the moment says of it.
        await set.world.relay.caughtUp;
        set.stage.begin();
        refresh();
      })
      .catch((error: unknown) => {
        console.error('The simulation could not start', error);
        failed = true;
      });
    const clock = setInterval(() => {
      if (running === null || busy) return;
      busy = true;
      void running.stage
        .tick(TICK_S)
        .catch((error: unknown) => {
          console.error('The show could not go on', error);
        })
        .finally(() => {
          busy = false;
          refresh();
        });
    }, TICK_S * 1000);
    return () => {
      stopped = true;
      clearInterval(clock);
    };
  });

  /**
   * Goes to a moment: on to a later one through those in between, each finished at once; back to
   * an earlier one, or to the start of this one, by opening the show again there.
   */
  async function goTo(target: number): Promise<void> {
    if (running === null) return;
    if (target <= moment) {
      const address = new URL(window.location.href);
      address.searchParams.set('momento', String(target + 1));
      window.location.assign(address);
      return;
    }
    while (running.stage.moment < target) await running.stage.next();
    refresh();
  }

  function setNetwork(up: boolean): void {
    if (running === null) return;
    running.world.networkUp = up;
    refresh();
  }

  function setPlaying(on: boolean): void {
    if (running === null) return;
    running.stage.playing = on;
    refresh();
  }

  /** A presenter's remote pages down and up: on to the next moment, back to the one before. */
  function onkeydown(event: KeyboardEvent): void {
    if (event.key === 'PageDown') void goTo(moment + 1);
    else if (event.key === 'PageUp') void goTo(Math.max(0, moment - 1));
    else return;
    event.preventDefault();
  }

  $effect(() => {
    document.documentElement.lang = locale;
  });
</script>

<svelte:window {onkeydown} />

<div class="simulator">
  <div class="screen">
    {#if running}
      <App world={running.standIn} />
    {:else}
      <p class="waiting chrome" role="status">
        {failed ? t('simulationFailed') : t('simulationPreparing')}
      </p>
    {/if}
  </div>

  <section class="presenter chrome" aria-label={t('simulation')}>
    <p class="caption">
      <span class="tag">{t('simulation')}</span>
      {#if !networkUp}
        <span class="tag down">{t('simulationNetworkDown')}</span>
      {/if}
      <span class="sentence" aria-live="polite">{show.moments[moment]?.caption}</span>
    </p>
    <div class="controls">
      <ol class="moments" aria-label={t('simulationMoments')}>
        {#each show.moments as { title }, index (index)}
          <li>
            <button
              class="small"
              class:current={index === moment}
              aria-current={index === moment ? 'step' : undefined}
              disabled={running === null}
              onclick={() => void goTo(index)}
            >
              <span class="number">{index + 1}</span>
              <span class="title">{title}</span>
            </button>
          </li>
        {/each}
      </ol>
      <div class="actions">
        <button
          class="small network"
          role="switch"
          aria-checked={networkUp}
          disabled={running === null}
          onclick={() => {
            setNetwork(!networkUp);
          }}
        >
          <Switch on={networkUp} />
          {t('simulationNetwork')}
        </button>
        <button
          class="small"
          disabled={running === null}
          onclick={() => {
            setPlaying(!playing);
          }}
        >
          {playing ? t('simulationPause') : t('simulationResume')}
        </button>
        <button
          class="small"
          class:primary={momentOver}
          disabled={running === null || moment >= show.moments.length - 1}
          onclick={() => void goTo(moment + 1)}
        >
          {t('simulationNext')}
        </button>
      </div>
    </div>
  </section>
</div>

<style>
  /* The app above, as high as the bar leaves it; the presenter's bar below. */
  .simulator {
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    height: 100dvh;
  }

  .screen {
    --app-height: 100%;

    position: relative;
    min-height: 0;
    overflow: hidden;
  }

  .waiting {
    display: grid;
    place-items: center;
    height: 100%;
    margin: 0;
  }

  .presenter {
    display: grid;
    gap: 0.5rem;
    padding: 0.6rem max(1rem, env(safe-area-inset-right)) calc(0.6rem + env(safe-area-inset-bottom))
      max(1rem, env(safe-area-inset-left));
    border-top: 2px solid var(--signal);
  }

  /* One sentence, read from across a room: as large as the screen is wide. */
  .caption {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 0.6rem;
    align-items: center;
    margin: 0;
    font-size: clamp(1rem, 0.7rem + 1.2vw, 1.6rem);
    font-weight: 500;
    line-height: 1.25;
  }

  .tag {
    padding: 0.1rem 0.5rem;
    font-size: var(--text-small);
    font-weight: 700;
    color: var(--ink);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    background: var(--warning);
    border-radius: var(--radius-control);
  }

  .tag.down {
    color: var(--on-danger);
    background: var(--danger-fill);
  }

  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    align-items: center;
    justify-content: space-between;
  }

  .moments,
  .actions {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  /* On a narrow screen the moments run off to the right, and are reached by sliding them. */
  .moments {
    min-width: 0;
    overflow-x: auto;
  }

  .presenter button {
    display: inline-flex;
    gap: 0.4rem;
    align-items: center;
    white-space: nowrap;
    border-color: var(--chrome-line);
  }

  .presenter button.current,
  .presenter button.primary {
    font-weight: 600;
    color: var(--on-accent);
    background: var(--accent);
    border-color: var(--accent);
  }

  .number {
    font-weight: 700;
  }

  /* A phone shows the moments by their numbers alone, but for the one under way. */
  @media (max-width: 40rem) {
    .moments button:not(.current) .title {
      display: none;
    }
  }
</style>
