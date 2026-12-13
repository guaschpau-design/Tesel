<!-- Look around (ADR-0171): the back camera's picture, full screen, with what Tesel knows over it
     where it is: the group's members, the way guided, and the few places nearest that matter.
     The heading tape at the top; whoever is out of the picture, at its side; a call for help, on
     top, with the way there. No settings: it closes with its button, or by lowering the phone. -->
<script lang="ts">
  import { bearingDegrees, distanceMeters } from '@tesel/core';
  import type { LatLon } from '@tesel/protocol';
  import type { Map as MapLibreMap } from 'maplibre-gl';
  import { onMount, untrack } from 'svelte';

  import { sunIsUp } from '../daylight/sky.ts';
  import { formatDistance } from '../format.ts';
  import type { Locale, Translate } from '../i18n/index.ts';
  import { activeSos } from '../incidents/incidents.ts';
  import { navigateTo, navigation } from '../navigation/navigation.svelte.ts';
  import { deviceLocation } from '../position/device-location.svelte.ts';
  import { terrain } from '../terrain/terrain.svelte.ts';
  import Pictogram from '../ui/Pictogram.svelte';
  import type { WorkspaceGroup } from '../workspace/workspace.ts';
  import { CameraPoseReader } from './camera-pose.svelte.ts';
  import HeadingTape from './HeadingTape.svelte';
  import { guideItem, memberItems, type LookItem } from './look-items.ts';
  import { LookView } from './look-view.svelte.ts';
  import { markText, placeMarks } from './layout.ts';
  import LookMark from './LookMark.svelte';
  import LookSheet from './LookSheet.svelte';
  import { sight, type Screen } from './projection.ts';

  interface Props {
    t: Translate;
    locale: Locale;
    map: MapLibreMap;
    group: WorkspaceGroup | null;
    onclose: () => void;
  }

  let { t, locale, map, group, onclose }: Props = $props();

  /** How often the places, heights and what is hidden are worked out again. */
  const REFRESH_MS = 3000;
  /** Lowered this far, the camera looking at the feet, for this long, the view closes. */
  const LOWERED_PITCH = -60;
  const LOWERED_MS = 800;
  /** With no orientation after this long, the phone does not give one. */
  const NO_COMPASS_MS = 3000;
  /** At most this many people out of the picture are named at each side. */
  const SIDE_MOST = 2;

  const pose = new CameraPoseReader();
  const view = untrack(() => new LookView(map, locale));
  let video: HTMLVideoElement | undefined = $state();
  let width = $state(0);
  let height = $state(0);
  let topBar = $state(0);
  let videoSize = $state({ width: 3, height: 4 });
  let cameraFailed = $state(false);
  let noCompass = $state(false);
  let selected: string | null = $state(null);
  let now = $state(Date.now() / 1000);

  const fix = $derived(deviceLocation.fix);
  const members = $derived(group ? memberItems(group.feed.state, group.self, now) : []);
  const guide = $derived(fix ? guideItem(fix.at, navigation.leg) : []);
  const items: LookItem[] = $derived([...members, ...guide, ...view.places]);
  const screen: Screen = $derived({
    width,
    height,
    videoWidth: videoSize.width,
    videoHeight: videoSize.height,
  });
  const sightings = $derived.by(() => {
    const { pose: camera } = pose;
    if (fix === null || camera === null || width === 0) return [];
    // Until the elevation is read, everything shows at the eye's own height.
    const eye = { at: fix.at, height: view.eye ?? 0, pose: camera };
    return items.map((item) => ({
      item,
      ...sight(eye, item.at, view.heights[item.key] ?? null, screen),
    }));
  });
  const inPicture = $derived(
    sightings
      .filter(({ inView, y }) => inView && y !== null && y > 0 && y < height)
      .sort((a, b) => b.metres - a.metres),
  );
  /** Where each mark in the picture is drawn: moved off the others and into the screen. */
  const spots = $derived(
    placeMarks(
      inPicture.map(({ item, metres, x, y }) => ({
        key: item.key,
        item,
        metres,
        label: markText(item, formatDistance(metres, locale)),
        x: x ?? 0,
        y: y ?? 0,
      })),
      { width, top: topBar },
    ),
  );
  const aside = $derived.by(() => {
    const out = sightings.filter(({ item, inView }) => item.kind === 'member' && !inView);
    const side = (right: boolean) =>
      out
        .filter(({ turn }) => turn > 0 === right)
        .sort((a, b) => a.metres - b.metres)
        .slice(0, SIDE_MOST);
    return { left: side(false), right: side(true) };
  });
  const call = $derived.by(() => {
    if (group === null || fix === null) return null;
    const sos = activeSos(group.feed.state, group.self).find(
      (view) => !view.mine && view.where.kind !== 'unknown',
    );
    if (sos === undefined || sos.where.kind === 'unknown') return null;
    const at = sos.where.at;
    return { sos, at, metres: distanceMeters(fix.at, at), bearing: bearingDegrees(fix.at, at) };
  });
  const sides = $derived([
    { side: 'left', list: aside.left },
    { side: 'right', list: aside.right },
  ] as const);
  /** What a tap opened: the thing, how far, and how much higher than this device. */
  const sheet = $derived.by(() => {
    const picked = sightings.find(({ item }) => item.key === selected);
    if (picked === undefined || picked.item.kind === 'guide') return null;
    const { item, metres } = picked;
    const own = view.heights[item.key] ?? null;
    return { item, metres, rise: own === null || view.eye === null ? null : own - view.eye };
  });
  const located = $derived(fix !== null);
  const night = $derived(fix !== null && !sunIsUp(fix.at, now * 1000));
  const notice = $derived.by(() => {
    if (cameraFailed) return t('lookAroundNoCamera');
    if (fix === null) return t('lookAroundNoFix');
    if (noCompass) return t('lookAroundNoCompass');
    return pose.unsure ? t('lookAroundCalibrate') : null;
  });

  $effect(() => pose.start());
  $effect(() => deviceLocation.use());

  // The back camera's picture, for as long as the view is open.
  onMount(() => {
    let stream: MediaStream | null = null;
    let closed = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(async (opened) => {
        stream = opened;
        if (closed || video === undefined) return;
        video.srcObject = opened;
        await video.play();
      })
      .catch(() => {
        cameraFailed = true;
      });
    return () => {
      closed = true;
      for (const track of stream?.getTracks() ?? []) track.stop();
    };
  });

  // The map, under the view, centred on this device, so that its tiles around it are loaded.
  onMount(() => {
    const before = {
      center: map.getCenter(),
      zoom: map.getZoom(),
      bearing: map.getBearing(),
      pitch: map.getPitch(),
    };
    return () => {
      map.jumpTo(before);
    };
  });
  $effect(() => {
    const at = fix?.at;
    if (at === undefined) return;
    untrack(() => {
      map.jumpTo({
        center: [at.lon, at.lat],
        zoom: Math.max(14, map.getZoom()),
        bearing: 0,
        pitch: 0,
      });
    });
  });

  // Places, heights and what is hidden, again every few seconds.
  $effect(() => {
    if (!located) return;
    // Read nothing of what it writes: the effect runs again only once there is a fix.
    const work = () => {
      untrack(() => {
        now = Date.now() / 1000;
        if (fix !== null) void view.refresh(fix.at, [...members, ...guide], terrain.onDemand);
      });
    };
    work();
    const every = setInterval(work, REFRESH_MS);
    return () => {
      clearInterval(every);
    };
  });

  onMount(() => {
    const wait = setTimeout(() => {
      noCompass = pose.pose === null;
    }, NO_COMPASS_MS);
    return () => {
      clearTimeout(wait);
    };
  });

  // Lowered to look at the feet, the phone goes back to the map.
  $effect(() => {
    if (pose.pitch === null || pose.pitch > LOWERED_PITCH) return;
    const lowered = setTimeout(onclose, LOWERED_MS);
    return () => {
      clearTimeout(lowered);
    };
  });

  function guideTo(item: Exclude<LookItem, { kind: 'guide' }>): void {
    if (item.kind === 'member') navigateTo({ kind: 'member', id: item.id, name: item.label });
    else navigateTo({ kind: 'point', at: item.at, name: item.label || t('mapPoint') });
    selected = null;
  }

  function goToCall(name: string, at: LatLon, member: LookItem | undefined): void {
    if (member?.kind === 'member') guideTo(member);
    else navigateTo({ kind: 'point', at, name });
  }
</script>

<div class="look" class:night bind:clientWidth={width} bind:clientHeight={height}>
  <video
    bind:this={video}
    playsinline
    muted
    onloadedmetadata={() => {
      if (video?.videoWidth) videoSize = { width: video.videoWidth, height: video.videoHeight };
    }}
  ></video>

  <div class="over">
    {#each inPicture as { item, metres } (item.key)}
      {@const spot = spots[item.key]}
      {#if spot}
        <LookMark
          {locale}
          {item}
          {metres}
          x={spot.x}
          y={spot.y}
          hidden={view.hidden[item.key] === true}
          onselect={() => {
            if (item.kind !== 'guide') selected = item.key;
          }}
        />
      {/if}
    {/each}

    {#each sides as { side, list } (side)}
      <div class="aside {side}">
        {#each list as { item, metres } (item.key)}
          <button class="edge" onclick={() => (selected = item.key)}>
            {#if side === 'left'}<Pictogram name="chevron" size={14} />{/if}
            {item.kind === 'member' ? item.label : ''}
            {formatDistance(metres, locale)}
            {#if side === 'right'}<Pictogram name="chevron" size={14} />{/if}
          </button>
        {/each}
      </div>
    {/each}

    <div class="top" bind:clientHeight={topBar}>
      {#if pose.pose}
        <HeadingTape
          {locale}
          heading={pose.pose.heading}
          guide={guide.length > 0 ? (navigation.leg?.bearing ?? null) : null}
          sos={call?.bearing ?? null}
        />
      {/if}
      {#if call}
        <p class="call" role="alert">
          {t('lookAroundCalls', { name: call.sos.author })} · {formatDistance(call.metres, locale)}
        </p>
      {/if}
      {#if notice}<p class="notice">{notice}</p>{/if}
    </div>

    <div class="bottom">
      {#if call}
        <button
          class="go"
          onclick={() => {
            const member = members.find(
              (item) => item.kind === 'member' && item.id === call.sos.event.origin,
            );
            goToCall(call.sos.author, call.at, member);
          }}
        >
          {t('lookAroundGoTo', { name: call.sos.author })}
        </button>
      {/if}
      <button
        class="back"
        aria-label={t('lookAroundBack')}
        title={t('lookAroundBack')}
        onclick={onclose}
      >
        <Pictogram name="close" size={26} />
      </button>
    </div>
  </div>

  {#if sheet}
    {@const { item } = sheet}
    <LookSheet
      {t}
      {locale}
      {item}
      metres={sheet.metres}
      rise={sheet.rise}
      {now}
      onguide={() => {
        guideTo(item);
      }}
      onclose={() => (selected = null)}
    />
  {/if}
</div>

<style>
  .look {
    position: fixed;
    inset: 0;
    z-index: calc(var(--layer-popup) + 1);
    /* Clipped, not hidden: a hidden overflow still scrolls to show a focused mark. */
    overflow: clip;
    background: #000;
    color: #fff;
  }

  video,
  .over {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  video {
    object-fit: cover;
  }

  /* At night, everything over the picture in amber, not to dazzle eyes used to the dark; a call
     for help stays red, which the dark-used eye sees without being dazzled. */
  .night .over > :global(*:not(.top, .bottom, .sos)),
  .night .top > :global(*:not(.call)),
  .night .back {
    filter: sepia(1) saturate(2.5) hue-rotate(-12deg) brightness(0.9);
  }

  .top {
    position: absolute;
    top: 0;
    right: 0;
    left: 0;
    padding-top: env(safe-area-inset-top);
    background: rgb(16 18 20 / 78%);
  }

  .call,
  .notice {
    margin: 0;
    padding: 0.6rem 1rem;
    font-size: var(--text-secondary);
    text-align: center;
  }

  .call {
    background: var(--danger);
    font-size: 1.05rem;
    font-weight: 700;
  }

  .notice {
    background: rgb(0 0 0 / 55%);
  }

  .aside {
    position: absolute;
    top: 45%;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .aside.left {
    left: 0;
  }

  .aside.right {
    right: 0;
    align-items: flex-end;
  }

  .edge {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    min-height: var(--control-size);
    padding: 0 0.75rem;
    border: 0;
    background: rgb(16 18 20 / 78%);
    color: #fff;
    font: inherit;
  }

  .left .edge {
    border-radius: 0 var(--radius-card) var(--radius-card) 0;
  }

  .left .edge :global(svg) {
    transform: scaleX(-1);
  }

  .right .edge {
    border-radius: var(--radius-card) 0 0 var(--radius-card);
  }

  .bottom {
    position: absolute;
    right: 1rem;
    bottom: calc(2rem + env(safe-area-inset-bottom));
    left: 1rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
  }

  .go {
    width: 100%;
    min-height: 3.5rem;
    border: 0;
    border-radius: var(--radius-card);
    background: var(--danger);
    color: #fff;
    font: inherit;
    font-weight: 700;
  }

  .back {
    display: grid;
    place-items: center;
    width: 3.75rem;
    height: 3.75rem;
    border: 1.5px solid rgb(255 255 255 / 50%);
    border-radius: 50%;
    background: rgb(16 18 20 / 80%);
    color: #fff;
  }
</style>
