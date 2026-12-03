# 0169. A presentation simulator: the app itself on a simulated world

- Status: Accepted
- Date: 2026-12-03

## Context

Tesel is to be shown to the people who would use it for a town: a civil protection officer, the head of the local police, a mayor. They decide in a meeting of half an hour, often by video call, and what they must see is what they are buying: their own team on one map, and that team still on the map when the mobile network fails. A demonstration in the street, with real nodes, comes later in the sale; the meeting needs something that works on a laptop, a projector or a phone, without nodes and without a second device.

The app once had a practice inside it, with simulated teammates who reacted to the user (ADR-0031 to ADR-0076). It was removed (ADR-0083, ADR-0086): too much for a user to learn from, and too much to carry in the app. `tools/simulator` still plays a scenario on a real group through a real server (`packages/scenario`), for screenshots and tests; it needs a computer and a group of its own, and it cannot take the network away.

Pau asked for a simulator for presentations, on a page of its own that the site does not link to, and insisted on one thing: it must be Tesel itself, not a film or a mock-up of it.

## Decision

- **The simulator is the app, mounted on a simulated world.** A second page of the web app, `simulador/` (`apps/web/simulador/index.html`, `src/simulation/main.ts`), mounts the same `App` the app's own page mounts. What is simulated is only what lies outside the app: the group's server, the node of the device, where the device is, and the people of the group. Every event is a real one, sealed with the group's keys, and reaches the app as from a server or over the air; the app cannot tell.
- **One seam in the app, `StandInWorld`** (`lib/stand-in.ts`): `App` takes a `world` and, where it is given one, opens its database under the world's name, links to the group's server through the world's socket (as tests already did, `GroupFeed.open`'s `createSocket`), and takes its radio links from the world (`RadioSession.takeLinksFrom`). The device's position is stood in for as the Android app does it (ADR-0125), in `navigator.geolocation`. Without a `world`, nothing changes.
- **A database of its own**, `tesel-simulation`, emptied and filled each time the page opens as that of someone who already coordinates the show's group (`simulation/device.ts`). The simulator never opens the device's real database: a presenter who uses Tesel keeps their groups untouched, and the app beside the simulator knows nothing of it.
- **The world** (`simulation/world/`): a relay in the page that speaks protocol §8 through sockets it hands out; a radio link that is linked when asked, hears what the world puts on the air and counts airtime as a MeshCore node does; a mesh that carries one packet at a time, each for its time on the air and twice over, as through a repeater, the most urgent first; and the phones of the members, each with its identity. With the network up, what the members send comes through the relay. With it down, the relay's links close and it comes over the mesh, positions only every half minute; the relay gives the rest when the network is back, as phones that kept it would.
- **A show** (`simulation/show.ts`) is an operation told in moments: who starts where, and what each member does and when in each moment, in the actions of a scenario (`@tesel/scenario`, which gains the roll call) plus going somewhere. The stage (`simulation/stage.ts`) plays it: the presenter moves on to the next moment when they wish, and what the moment had left happens at once; a pause holds everything. Opened at a later moment, by the address, the earlier ones are played as past.
- **Members keep to the streets.** `WalkNetwork` returns to `@tesel/scenario`, built from the base map's roads as the map's own tiles give them (`simulation/streets.ts`), and now joins streets that cross without sharing a point there, which a map made for looking at often draws. A show names places by their coordinates; the ways between them are found when it opens.
- **The presenter's bar**, under the app (`Simulator.svelte`): «Simulación», always in sight; one sentence saying what the moment shows; the moments; a switch for the mobile network; pause; next. A presenter's remote moves on and back (Page Down, Page Up). Going back opens the page again at that moment.
- **The simulated members answer the viewer** (`simulation/answers.ts`): every one of them a roll call, the nearest one an SOS. Nothing else: a task the viewer gives is not taken up.
- **The first show**: an orange warning for rain in Torredembarra, the town of the first pilot, in Spanish and English. Places are the town's, from OpenStreetMap; people are made up. Nothing dramatic happens in it: an underpass closed, a care home warned, the network gone and back, a volunteer's sprained ankle, three streets warned door to door.
- **Not linked, not listed.** No page of the site or the app links to `/app/simulador/`; the page says `noindex`, and `robots.txt` already keeps `/app/` from search engines. `tesel.eu/simulador/` is a page of the site that does nothing but lead there. The address carries which show (`show`), the moment to open at (`momento`) and the language (`lang`).

## Consequences

- What a town's officer touches in the simulator is what they will touch on the day: the simulator cannot show a feature the app lacks, nor hide one it has.
- The app carries one more prop and three small seams, and its service worker keeps the simulator's page and code, some 15 kB compressed, for every user: the price of a simulator that opens, and goes back a moment, without a network.
- The mesh is simulated more kindly than a real one: positions every half minute, where the app's scheduler sends them every two (ADR-0015), and no packet is ever lost. The bar's captions say that the mesh is slower, not how much.
- Events of steps that happen at once, as when the presenter moves on, are stamped a second apart so that the app keeps their order: for a few seconds some run ahead of the clock.
- A show is tied to a place by a handful of coordinates, so one for another town is an afternoon's work, not a development; a show per account of the commercial plan is the next step, with shows for a crowded event, a wildfire and a chemical alert.
- `tools/simulator` stays as it is: a scenario on a real group, for screenshots and load tests. The two share `@tesel/scenario`.
