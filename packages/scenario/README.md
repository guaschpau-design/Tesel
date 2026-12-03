# @tesel/scenario

Staged operations as data: who takes part, where each member walks, and what they do and when (chat, markers, shapes, SOS calls, their acknowledgements and cancellations, what members carry, teams, tasks and their progress, roll calls, reports and sweeps). `plan()` turns a scenario into the events to send, in time order: each member's announcement, their positions along the route and the scenario's steps. A `ScenarioPerformer` then sends them one by one: it turns each planned event into a Tesel event still without its header, which the sending device fills in, and remembers what has been sent for the steps that refer to it. Members are named by alias.

`WalkNetwork` keeps simulated members to the streets and paths of a map: built from its lines, it finds the shortest way between two points along them, so that nobody walks through a building.

Pure TypeScript, no I/O: the same scenario always gives the same plan. Two runners send events through a `ScenarioPerformer`:

| Runner                                                                                                      | Where the events go                                                           |
| ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [`tools/simulator`](../../tools/simulator/README.md) (`src/play.ts`)                                        | Through the relay, one simulated device per member, for demos and screenshots |
| The presentation simulator, [`apps/web/src/simulation`](../../apps/web/src/simulation/README.md) (ADR-0169) | To the app itself, through a relay and a radio that exist only in the browser |

| File                                             | Responsibility                                                                      |
| ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `scenario.ts`                                    | The scenario model, its plan and where a member is on their route                   |
| `event-draft.ts`                                 | The event of each planned action, and `ScenarioPerformer`, which sends them in turn |
| `walkways.ts`                                    | The network of streets and paths, and the shortest way along it                     |
| `network-builder.ts`, `plane.ts`, `min-queue.ts` | What the network is built and searched with                                         |
