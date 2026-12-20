# 0170. Draw OpenStreetMap's landmarks, dry riverbeds and the uses of buildings on the maps

- Status: Accepted
- Date: 2026-12-13

## Context

Pau shared a video of a server that prints military-style maps and asked what our topographic, tactical and urban maps could learn from it. Of the eight ideas proposed he chose five for a first phase:

- power lines with their towers, and telecommunication masts: obstacles to a helicopter or a drone, landmarks across country, and high ground to think of for a radio repeater;
- peaks with their height, as the national mapping agency's map writes them;
- helipads and emergency landing sites;
- dry riverbeds (ramblas) that stand out: they flood at once in a storm, as in the DANA of 2024, and the urban map did not draw them at all;
- on the urban map, the use of each building where it matters in an emergency: health, education, care homes, emergency services and industry (a chemical risk).

The base map's builds (Protomaps) keep none of the power lines, masts or care homes, and keep peaks without their height. Nor do ours keep which rivers and streams run dry: the dashes the topographic and tactical maps had for them (ADR-0136) were never drawn. The topographic map already marked the heights of the mountains IGN names, read from the elevation (ADR-0155), under IGN's name of each, from zoom 13. Overture's buildings, which we already publish, keep each building's `class` where OpenStreetMap or another source gives it. A woods' layer of evergreen or deciduous trees, from the Mapa Forestal de España, is left for a second phase: a new source, and Spain only.

## Decision

- **The server builds an archive of landmarks every week** (`apps/server/src/maps/build-landmarks.ts`, `tesel-landmarks.timer`, Tuesdays, so as not to ask Overpass on the day of the aid points): OpenStreetMap's power lines (`power=line`) with their highest voltage in kilovolts, a point at each of their nodes as their towers, telecommunication masts and towers (`man_made=mast`, `man_made=tower` + `tower:type=communication`), peaks with a height (`natural=peak` + `ele`), rivers and streams that run dry (`waterway=river|stream` + `intermittent=yes`) and care homes (`social_facility=nursing_home`, `amenity=nursing_home`), as areas where they are drawn as one. Layers `power` (zooms 10–14), `tower` (13–14), `mast` (12–14), `peak` (10–14), `dry` (11–14) and `care` (13–14), published at `/maps/landmarks.pmtiles` with its ODbL notice.
- **One script builds both weekly OpenStreetMap archives**, `deploy/vps/openstreetmap-layer.sh aid-points|landmarks`, which takes the place of `aid-points.sh`; asking Overpass is shared (`overpass.ts`), and so is writing several layers, each at its own zooms, into one archive (`geojson-archive.ts`). The tiler keeps every tile it cuts, which for a country's power lines at street zooms passed the build's gigabyte: each zoom is now cut a block of the map (zoom 8, some 150 km) at a time, with only the features that reach it, in some 250 MB.
- **The maps draw them** (`map/style/landmarks.ts`), the topographic and tactical maps all but the care homes, the urban map all but the peaks:
  - power lines in the dark grey of a paper map's, from a valley's zoom, a small white square at each tower and the voltage along the line from zoom 14;
  - masts with the app's mast sign and their name, from zoom 13;
  - peaks with a black triangle, their name and their height in metres, from zoom 11, over the national mapping agency's names of the terrain, which give way where both name the same peak; where peaks crowd, the highest keep their place. The heights read from the elevation (ADR-0155) are left out within 300 m of one of these, which were measured: they mark the mountains OpenStreetMap gives no height for;
  - care homes tinted pink over their buildings, with their name close up.
- **Emergency landing sites** (`emergency=landing_site`) join the aid points, drawn from zoom 12 with their name: the helipad's «H» in blue, on white with a dashed blue edge, as ground rather than a service. Helipads are blue too, on the solid circle of the other services.
- **Dry riverbeds**, from the landmarks, are drawn over the base map's streams on a bed of the map's bare land, which hides its line, in dashes and dots wider than a stream, from zoom 11, on the three maps: the urban map now draws its streams as the others do.
- **The urban map tints its buildings by use**, from their `class`: hospitals red; schools, kindergartens, colleges and universities yellow; fire stations and military buildings blue; industrial buildings, factories, warehouses, silos and tanks violet; the rest grey. Their grounds on the base map (hospital, school, industrial, military land) take a paler tint of the same, so a hospital whose buildings carry no class still shows. Raised in 3D, buildings keep their colour.
- **Offline**: the landmarks are downloaded with each area, as the aid points.

## Consequences

- Peaks without a height in OpenStreetMap are not drawn as such; on the topographic map, in Spain, the height read from the elevation still marks them under IGN's name.
- Many buildings carry no class (those of the cadastre in Spain, most of all): they stay grey, and the grounds' tint is what tells the use there.
- A week at most between a line, a mast or a care home mapped and shown. Each server needs its installer run again for the new weekly job, and for the first build.
- A cell of three degrees can hold more than Overpass will answer at once: the first build on tesel.eu stopped at 22 of 48, where Overpass answered with an error page in place of JSON (the cell of southern Portugal and western Andalusia, dense with power lines and dry streams drawn whole). Since then (`overpass.ts`), a cell Overpass cannot answer whole is asked again in four quarters, and those in four again, down to 0.75°; an answer cut short by an error is taken for one, not for all there is; and the build's log says what Overpass said instead of an answer.
- Nor does the whole area fit in a build's memory as GeoJSON: the build of 2026-12-15 ran out of the server's half a gigabyte of heap at cell 33 of 48, with 243,896 elements kept. Since then, each element is turned into its landmarks as it comes and dropped (`eachOverpassElement`), and the landmarks keep their coordinates in typed arrays, made into GeoJSON again only while the tiler cuts them: some five times less memory for the same archive.
