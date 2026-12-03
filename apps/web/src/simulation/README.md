# The presentation simulator

The app itself, mounted on a world that exists only in the page: a group's server, the device's node, the mobile network and the phones of a town's team ([ADR-0169](../../../../docs/decisions/0169-the-presentation-simulator.md)). It is the second page of the web app, served beside it at `simulador/` and linked from nowhere.

```
https://tesel.eu/app/simulador/?show=torredembarra&momento=3&lang=en
```

| In the address | Meaning                                                 |
| -------------- | ------------------------------------------------------- |
| `show`         | Which show (`shows/index.ts`); the first one by default |
| `momento`      | The moment to open at, from 1; the ones before are past |
| `lang`         | `es` or `en`; the browser's language by default         |

In development, `pnpm dev` serves it at `/simulador/`.

| File                     | Responsibility                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| `main.ts`                | Reads the address and mounts the simulator                                                      |
| `Simulator.svelte`       | The screen: the app on the simulated world, and the presenter's bar under it                    |
| `boot.ts`                | Sets a show up before the app is mounted: device, world, streets and stage                      |
| `device.ts`              | The simulator's own database, filled as that of whoever coordinates the show's group            |
| `show.ts`                | What a show is: members, and moments with what each member does and when                        |
| `shows/`                 | The shows, each with its words in Spanish and English                                           |
| `stage.ts`               | Plays a show: its clock, its moments, the members' steps and positions                          |
| `walker.ts`              | Where a member is from moment to moment, along a way                                            |
| `streets.ts`             | The streets round a place, read from the base map's tiles, as a network to walk                 |
| `answers.ts`             | What the members do in answer to the viewer: a roll call, an SOS                                |
| `world/world.ts`         | The world: the members' phones, the network up or down, what goes through the server or the air |
| `world/relay.ts`         | The group's server, in the page (protocol §8)                                                   |
| `world/mesh.ts`          | The mesh: one packet on the air at a time, the most urgent first                                |
| `world/radio-link.ts`    | The device's node, as the app's radio contract                                                  |
| `world/gps.ts`           | Where the device is, in place of the browser's Geolocation                                      |
| `world/listening-app.ts` | For tests: the app's side of the world, without the app                                         |

## Writing a show

A show is data (`show.ts`): where the viewer and each member start, and the moments of the story. Each moment has a title for the bar, one sentence for the caption, whether the mobile network works while it lasts, and its steps: what a scenario's members do ([`@tesel/scenario`](../../../../packages/scenario/README.md)) or `go`, to a place, along the streets. Give places by their coordinates, taken from the map; markers and the places of tasks are moved to the nearest street. Keep texts short: everything must fit a packet of the mesh, and `shows/shows.test.ts` checks it. Add the show to `shows/index.ts`.
