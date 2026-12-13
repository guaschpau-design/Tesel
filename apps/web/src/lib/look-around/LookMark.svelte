<!-- One thing on the camera view (ADR-0171), where it is on the picture: a member's circle with
     their initials, red while they call for help; a service with its pictogram; a peak with its
     height; or the way guided, in red. Each with how far it is. What is hidden behind the ground
     or a building is faded, not left out. -->
<script lang="ts">
  import { formatDistance } from '../format.ts';
  import type { Locale } from '../i18n/index.ts';
  import Pictogram from '../ui/Pictogram.svelte';
  import { initialsOf, type LookItem } from './look-items.ts';

  interface Props {
    locale: Locale;
    item: LookItem;
    metres: number;
    x: number;
    y: number;
    hidden: boolean;
    onselect: () => void;
  }

  let { locale, item, metres, x, y, hidden, onselect }: Props = $props();

  const distance = $derived(formatDistance(metres, locale));
  // A call for help is never faded: where it is matters more than whether a hill is in the way.
  const sos = $derived(item.kind === 'member' && item.sos);
  const faded = $derived(!sos && (hidden || (item.kind === 'member' && item.stale)));
</script>

<button
  class="mark"
  class:faded
  class:sos
  style:transform="translate({x}px, {y}px)"
  onclick={onselect}
>
  {#if item.kind === 'member'}
    <span class="disc member">{initialsOf(item.label)}</span>
    <span class="label"><b>{item.label}</b> {distance}</span>
  {:else if item.kind === 'service'}
    <span class="disc" style:background="var(--tone-{item.tone})">
      <Pictogram name={item.glyph} size={18} />
    </span>
    <span class="label"
      >{#if item.label}<b>{item.label}</b>{/if}
      {distance}</span
    >
  {:else if item.kind === 'peak'}
    <span class="peak" aria-hidden="true"></span>
    <span class="label light"><b>{item.label}</b> {Math.round(item.height)} m</span>
  {:else}
    <span class="label guide">{distance}</span>
  {/if}
</button>

<style>
  .mark {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
    min-width: var(--control-size);
    min-height: var(--control-size);
    padding: 0;
    border: 0;
    background: none;
    color: #fff;
    font: inherit;
    /* Its middle on the point: half its own width back, and its disc's half height up. */
    translate: -50% -1.4rem;
    transition: opacity 0.3s;
  }

  .faded {
    opacity: 0.5;
  }

  .disc {
    display: grid;
    place-items: center;
    width: 2.75rem;
    height: 2.75rem;
    box-sizing: border-box;
    border: 3px solid #fff;
    border-radius: 50%;
    font-size: 0.95rem;
    font-weight: 700;
  }

  .member {
    background: var(--member);
  }

  .sos .member,
  .sos .label {
    background: var(--danger);
  }

  .faded .member {
    border-style: dashed;
  }

  .label {
    padding: 0.2rem 0.6rem;
    border-radius: var(--radius-control);
    background: rgb(16 18 20 / 78%);
    max-width: 14rem;
    box-sizing: border-box;
    overflow: hidden;
    font-size: 0.9rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .label.light {
    background: rgb(255 255 255 / 92%);
    color: #1f1a14;
  }

  .label.guide {
    background: var(--danger);
    font-weight: 700;
  }

  .peak {
    width: 0;
    height: 0;
    border-right: 0.55rem solid transparent;
    border-bottom: 0.95rem solid #1f1a14;
    border-left: 0.55rem solid transparent;
    filter: drop-shadow(0 0 1px #fff);
  }
</style>
