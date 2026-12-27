# Fine, You Drive

![Fine, You Drive](preview.jpg)

You say the bus is always late. Fine, you drive.

A 3D browser game set on the real route 6 in London, Ontario: from University Hospital, through Western's campus and down Richmond to King. You take over a real trip, exactly as late as its driver was, and try to do better than they did.

## Play

Any static file server works. From this folder:

```
npm install
npm run build
npx serve site
```

| Key | What it does |
|---|---|
| Arrows or WASD | Drive. Normal braking is gentle; hold Shift with it to stop hard |
| Space | Doors |
| C | Behind the bus, driver's seat, or from above |
| R | Back on the road if you get stuck |
| H, M, Esc | Horn, mute, pause |

Phones get on-screen buttons. A gamepad's stick and triggers work too.

## What is real

- Streets, building footprints, business names, crossings and traffic light positions: OpenStreetMap contributors, under the ODbL.
- Stops, the timetable and 15 recorded trips: London Transit's public feeds, recorded on December 23 and 24, 2026 by the `late-again` project. Where a stop had no reading, the time is filled in from the stops on either side.
- Made up: riders, traffic, light timings, street trees, shopfronts, window lights. The ground is flat. The two campus towers are modelled by hand.

Unofficial. Not run or endorsed by London Transit or Western University.

## How it fits together

- `tools/build-data.mjs` packs the corridor around the route into `site/data/route-6.json` (it needs the `late-again` folder beside this one, with its map and recordings).
- `src/drive.js` (how the bus moves) and `src/shift.js` (the rules and scoring) have no graphics in them, so `npm test` can check them.
- `src/ground.js`, `buildings.js`, `props.js`, `campus.js`, `busmodel.js` build the world. There are no model files, textures or sound files; everything is made in code.
- Add `?auto=1` to the address and the bus drives itself. That is how whole shifts are tested.
