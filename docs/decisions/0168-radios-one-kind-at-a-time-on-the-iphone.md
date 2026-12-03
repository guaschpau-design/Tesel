# 0168. Radios listed one kind at a time on the iPhone

- Status: Accepted
- Date: 2026-12-03

## Context

Tesel asks the browser for radios of both kinds it speaks in one search, one filter per kind: MeshCore first, Meshtastic after (ADR-0098). Chrome and Edge on Android, Windows and macOS list radios of both kinds.

Pau tried SenseCAP MeshTracker X1 trackers with Meshtastic on an iPhone, in Bluefy, the browser with Web Bluetooth there (ADR-0016). Tesel listed his MeshCore radios but not the trackers. The trackers did appear:

- in the Meshtastic app on the same iPhone;
- in Meshtastic's own web client in Bluefy, which asks for Meshtastic radios alone;
- in Tesel on a Mac.

Bluefy lists only the kind it is asked for first.

Pau did not want the user to choose between MeshCore and Meshtastic: they should not have to know which their radio runs.

## Decision

- **On an iPhone or an iPad, the picker shows one kind of radio at a time** (`pickRadio` with `onePerKind`, `radio-families.ts`). When the user closes a list without picking a radio, the next kind's list opens by itself. Closing the last list closes the picker, as before.
- **It remembers the order while the app is open.**
  - The kind picked last is listed first, so a tracker user finds theirs in the first list the next time.
  - A kind whose list was closed without a pick goes after the others.
- **If the browser opens a second list only on a tap of its own,** the app says so: «¿No estaba tu nodo en esa lista? Pulsa «Conectar nodo» otra vez…». The next tap starts with the kind not yet shown.
- **The help under «Conectar nodo» says it on those devices:** nodes come in two lists; if yours is not in the first, close it and the other opens.
- Everywhere else nothing changes: one list with every kind.

## Consequences

- On an iPhone, someone whose radio is not of the kind listed first closes one list before seeing it, once per session.
- No kind is named to the user; the radio's service still tells Tesel which it is.
- Whether Bluefy opens the second list by itself could not be tried before publishing. If it does not, the tap the app asks for does the same.
