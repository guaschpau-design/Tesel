# 0172. Say each thing once on the home page

- Status: Accepted
- Date: 2026-12-23

## Context

The home page (ADR-0088, ADR-0142) said the same things several times: that Tesel is free, needs no sign-up and is encrypted, in up to five places; what a team needs to know, in three sections running; the mesh, in the opening, a principle, a long paragraph and the three schemes. It used many words for one thing (coverage, network, signal, connection, channel) and terms a hiking group does not know. Pau asked for texts that are easier to understand, less being more, and approved these after seeing them on the page.

## Decision

- Each idea is said once, in the section it belongs to. «Por qué Tesel» is gone: its four principles repeated the rest of the page.
- Two words are fixed: «cobertura» ("coverage") for the phone's and «la malla» ("the mesh") for the nodes'. The page does not say «red» ("network") alone.
- «Qué hace» is headed «El mismo mapa para todo el equipo» ("The same map for the whole team"), in place of the "common operating picture" of ADR-0142, with one line for each thing the app does.
- The communications keep the three schemes, with a line or two each, and three facts. LoRa and the 868 MHz band are named only in the question about which nodes work.
- Privacy is one paragraph and the notice about 112. The questions the page already answers (installing, the map offline) are gone.
- The page speaks to one reader («tú»), except the questions, which a team asks.

## Consequences

- The page has little more than half the words it had, in both languages.
- Detail left out (situation reports' contents, danger areas that warn, the server passing on encrypted messages) is found by using the app.
- A new text for the page starts by looking for where the page already says it.
