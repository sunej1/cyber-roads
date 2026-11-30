# Cyber Roads

Fly a hovercar through Meridian City in your browser. [Play Cyber Roads](https://sunej1.github.io/cyber-roads/).

**Explore Meridian** starts in free flight above a river crossing. Each strip of land between neighboring rivers carries two skytrain lines. Expressways cross selected bridge sites and descend to ground arterials. Streets, canals, vacant parcels and elevated infrastructure stream around the hovercar as it travels.

**Inspect city plan** shows the surrounding region. Select a nearby district or click a district on the map, then choose **Fly here** to inspect it. **Start guided flight** follows a circuit over the river and the inland transit corridors.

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

The pause menu lets you resume in the current mode or restart at the river crossing. Touch devices have on-screen flight controls. The 3D view requires a browser with WebGL 2.

## Develop locally

Use Node.js 22.12 or later. The game uses Vite, Three.js, and WebGL 2. The street plan, atlas and guided route share the procedural district geometry. The daylight review starts with ray effects off. Ground textures include [Poly Haven CC0 scans](https://polyhaven.com/license).

```sh
npm ci
npm run dev
npm test
npm run build
```

The flyable infrastructure uses locally bundled Poly Haven scans for [precast concrete](https://polyhaven.com/a/concrete_slab_wall_02), [corrugated station roofs](https://polyhaven.com/a/corrugated_iron), and [compacted earth](https://polyhaven.com/a/dirt_aerial_02). Platforms carry the [Utility Box 02](https://polyhaven.com/a/utility_box_02) model with reduced-resolution textures. These assets are [CC0](https://polyhaven.com/license).
