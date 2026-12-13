// Where each mark goes on the camera view (ADR-0171): on its point, unless that would cover a
// mark already placed or leave the screen. Marks are placed most important first: calls for
// help, then the way guided, then members, then places, nearest first within each; a later mark
// that would cover one already placed climbs above it; a place with no room left below the top
// bar is left out, never a member. Sizes are estimated from the label's
// length, which is near enough to keep labels apart without measuring them.

import type { LookItem } from './look-items.ts';

/** A mark to place: its point on the screen and the text of its label. */
export interface MarkSpot {
  key: string;
  item: LookItem;
  metres: number;
  label: string;
  x: number;
  y: number;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Room kept between marks and from the screen's sides, in pixels. */
const GAP = 4;
/** About how wide one character of a label is, and the label's padding. */
const CHARACTER_PX = 8;
const LABEL_PADDING_PX = 20;
/** The widest a label grows before its name is cut short: 14rem, as LookMark.svelte draws it. */
const LABEL_MOST_PX = 224;
const LABEL_PX = 26;
const DISC_PX = 44;
const PEAK_PX = 15;
/** Between the disc and its label. */
const INNER_GAP_PX = 5;
/** How far above its point a mark starts: the disc's half height. */
const ABOVE_POINT_PX = 22;

const PLACE_RANK = 3;

function rank(item: LookItem): number {
  if (item.kind === 'member' && item.sos) return 0;
  if (item.kind === 'guide') return 1;
  if (item.kind === 'member') return 2;
  return PLACE_RANK;
}

/** A mark's label as it reads, with how far it is given as text. */
export function markText(item: LookItem, distance: string): string {
  if (item.kind === 'guide') return distance;
  if (item.kind === 'peak') return `${item.label} ${String(Math.round(item.height))} m`;
  return `${item.label} ${distance}`.trim();
}

/** About how big a mark is: its width and its height. */
export function markSize(item: LookItem, label: string): { width: number; height: number } {
  const width = Math.min(
    LABEL_MOST_PX,
    Math.max(DISC_PX, label.length * CHARACTER_PX + LABEL_PADDING_PX),
  );
  if (item.kind === 'guide') return { width, height: LABEL_PX };
  const top = item.kind === 'peak' ? PEAK_PX : DISC_PX;
  return { width, height: top + INNER_GAP_PX + LABEL_PX };
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * Each mark's middle and its disc's middle, moved where needed, by key; a place left out has
 * none. `area` is the screen's width and the highest a mark may reach, under the top bar.
 */
export function placeMarks(
  spots: readonly MarkSpot[],
  area: { width: number; top: number },
): Record<string, { x: number; y: number }> {
  const order = [...spots].sort((a, b) => rank(a.item) - rank(b.item) || a.metres - b.metres);
  const placed: Box[] = [];
  const result: Record<string, { x: number; y: number }> = {};
  for (const spot of order) {
    const { width, height } = markSize(spot.item, spot.label);
    const half = width / 2;
    const x = Math.min(Math.max(spot.x, half + GAP), Math.max(half + GAP, area.width - half - GAP));
    let top = spot.y - ABOVE_POINT_PX;
    let box = { left: x - half, top, right: x + half, bottom: top + height };
    for (let covered = placed.find((other) => overlaps(box, other)); covered;) {
      top = covered.top - height - GAP;
      box = { left: x - half, top, right: x + half, bottom: top + height };
      covered = placed.find((other) => overlaps(box, other));
    }
    if (top < area.top && rank(spot.item) === PLACE_RANK) continue;
    placed.push(box);
    result[spot.key] = { x, y: top + ABOVE_POINT_PX };
  }
  return result;
}
