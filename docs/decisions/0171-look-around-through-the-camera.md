# 0171. Look around through the camera

- Status: Accepted
- Date: 2026-12-13

## Context

Pau asked for an augmented reality view: the phone's camera, with the group's members, the places that matter, the way guided and a compass over the picture. Of the two ways to build one, he chose the one that places things by position (GPS and compass), which works in the web app on every phone and offline, over the one anchored to the ground (ARKit, ARCore, WebXR), which the iPhone's browsers do not offer and, to fit a city's streets, needs Google's servers. He asked for it to be simple: the first sketches had too many options; he wanted the heading tape kept.

## Decision

- **A button on the map, «Mirar alrededor»**, on phones and tablets with a camera, opens the back camera's picture full screen. It closes with its button, or by lowering the phone to look at the feet. It has no settings.
- **Where the camera points** comes from the phone's orientation (`look-around/pose.ts`): on Android the absolute orientation, its heading worked out for the camera's own axis; on an iPhone the compass heading it gives (`webkitCompassHeading`), asked for from the tap that opens the view. Readings are eased, so that labels glide. The picture's width in degrees is taken as a phone main camera's, about 65° along its long side, fitted to cover the screen.
- **What shows on the picture** (`look-items.ts`), each at its direction and height (`projection.ts`), with its distance:
  - always, the group's members, a circle with their initials, red while they call for help; those out of the picture are named at its side, the nearest two each side;
  - where guidance leads next, in red, with the heading tape marking its direction;
  - of the places, only the nearest that matter, five at most: health, fire and police stations, helipads and landing sites within a few kilometres, defibrillators within 300 m, and peaks with their height within 10 km, from the map's tiles loaded round the device (`places.ts`).
- **Heights** come from the elevation tiles: this device's ground, and each thing's, plus a person's eyes or a sign; a peak's own height. What the ground or, within 1.5 km, a building stands in front of is faded, never left out (`sight.ts`). Worked out every three seconds (`look-view.svelte.ts`), not with every turn of the phone.
- **Marks never cover each other or leave the screen** (`layout.ts`): placed most important first — a call for help, the way guided, members, then places, nearest first — a mark that would cover one already placed climbs above it, and one at the edge is pulled in. A call for help is never faded.
- **The heading tape** at the top: degrees and compass points sliding by, the heading in the middle.
- **A call for help** of another member shows on top in red, with its distance and one button, «Ir hacia …», which guides there.
- **A tap on a member or a place** opens a card: how far, about how long on foot, when a member last told where they were, and one button to be guided there (the map's own guidance), which then shows on the picture.
- **At night**, from the sun's height where the device is, everything over the picture turns amber, but a call for help, which stays red. When the iPhone says its compass is unsure, a line asks to wave the phone in a figure of eight; with no camera, or no compass, a line says so and the rest still works.
- **Nothing is sent or kept**: the picture never leaves the phone.

## Consequences

- A phone's compass is off by several degrees, and more near metal or a car: things close by may sit a little off. The view is for finding direction to what is tens of metres away or more.
- The camera, the GPS and the compass together spend the battery: the view is for a moment, and closes as the phone is lowered.
- Places are those of the map's tiles loaded round the device: the view centres the map under it, and puts it back as it was when it closes.
- The camera's width is assumed, not measured: a phone with a much wider or narrower main camera places things a little off sideways.
