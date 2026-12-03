# 0168. Every device nearby in the radio picker on the iPhone

- Status: Accepted
- Date: 2026-12-03

## Context

Tesel asks the browser for radios of both kinds it speaks in one search, one filter per kind: MeshCore first, Meshtastic after (ADR-0098). Chrome and Edge on Android, Windows and macOS list radios of both kinds.

Pau tried SenseCAP MeshTracker X1 trackers with Meshtastic on an iPhone, in Bluefy, the browser with Web Bluetooth there (ADR-0016). Tesel listed his MeshCore radios but not the trackers. The trackers did appear:

- in the Meshtastic app on the same iPhone;
- in Meshtastic's own web client in Bluefy, which asks for Meshtastic radios alone;
- in Tesel on a Mac.

Bluefy lists only the devices that match the first of several filters.

Pau did not want the user to choose between MeshCore and Meshtastic: they should not have to know which their radio runs.

A first answer showed one kind per list, the next when the user closed a list without a pick. In Bluefy, closing the first list opened nothing more.

## Decision

- **On an iPhone or an iPad, the picker lists every Bluetooth device nearby**: `acceptAllDevices`, with the services of both kinds as optional services (`pickRadio` with `everyDevice`, `radio-families.ts`). The radio's service still tells Tesel which kind it is, once connected.
- **A device picked that is no radio is let go at once**, and the app says so: «Ese dispositivo no es un nodo…». A radio's name usually carries the last four characters of its address, written on its back.
- **The help under «Conectar nodo» says it on those devices:** the list shows every Bluetooth device nearby; pick your node.
- Everywhere else nothing changes: one list, with radios of both kinds only.

## Consequences

- On an iPhone, the list may show headphones, watches and other devices besides the radios, one tap and one list all the same.
- No kind is named to the user.
- Bluefy has to support `acceptAllDevices`; it could not be tried before publishing.
