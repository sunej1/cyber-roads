# Cyber Roads

Fly a hovercar through Meridian City in your browser. [Play Cyber Roads](https://sunej1.github.io/cyber-roads/).

**Explore Meridian** starts in a stationary hovercar looking upriver over the working Docklands berths. **Start guided flight** follows a continuous circuit through eleven districts. The current stage leaves the parcels vacant for review of streets, terrain, transit and public space.

**Inspect city plan** opens the overhead atlas. Select a district on the map or in the key to see streets, parcel boundaries and named public spaces. **Fly here** enters free flight there. Riverfront Commercial opens along the quay facing the middle road bridge. The elevated passenger line connects four northern public destinations. Freight tracks connect the southern berths with the industrial waterfront.

| Control | Action |
| --- | --- |
| W / S or up / down | Throttle / brake |
| A / D or left / right | Steer |
| Space / Ctrl or E / Q | Climb / descend |
| Shift + throttle | Boost |
| M or City plan | Inspect the city atlas |
| C or the camera button | Chase / nose camera |
| Drag the 3D view | Look around |
| V | Take control or join guided flight |
| R | Optional recovery to a nearby safe air lane at rest. You keep control. |
| Esc | Pause / resume |

The pause menu lets you resume in the current mode or restart at Docklands. Touch devices have on-screen flight controls. The 3D view requires a browser with WebGL 2.

## Develop locally

Use Node.js 22.12 or later. The game uses Vite, Three.js, and WebGL 2. The street plan, atlas and guided route share the surveyed district geometry. The daylight review starts with ray effects off. Ground textures include [Poly Haven CC0 scans](https://polyhaven.com/license).

```sh
npm ci
npm run dev
npm test
npm run build
```
