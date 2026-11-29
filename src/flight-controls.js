import { MathUtils, Vector3 } from 'three';

export function intersectsBuilding(position, building, clearance = 3.5) {
  if (position.y >= building.h + clearance || position.y <= (building.base ?? -Infinity) - clearance) return false;
  const dx = position.x - building.x, dz = position.z - building.z;
  if (!building.yaw) return Math.abs(dx) < building.w / 2 + clearance && Math.abs(dz) < building.d / 2 + clearance;
  const max = (building.w + building.d) / 2 + clearance;
  if (Math.abs(dx) >= max || Math.abs(dz) >= max) return false;
  const sin = Math.sin(building.yaw), cos = Math.cos(building.yaw);
  return Math.abs(dx * cos - dz * sin) < building.w / 2 + clearance
    && Math.abs(dx * sin + dz * cos) < building.d / 2 + clearance;
}

export function randomFor(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const trial = new Vector3();
const damp = MathUtils.damp;

export function steerFlight(flight, input, dt, floor, buildings, blocked) {
  const steer = Number(input.has('right')) - Number(input.has('left'));
  const vertical = Number(input.has('rise')) - Number(input.has('sink'));
  const accelerating = input.has('throttle');
  const braking = input.has('brake');
  if (braking) flight.speed = damp(flight.speed, 0, 5.2, dt);
  else if (accelerating) flight.speed = damp(flight.speed, input.has('boost') ? 105 : 65, 1.5, dt);
  else flight.speed = damp(flight.speed, Math.min(18, flight.speed), 0.85, dt);
  flight.lift = damp(flight.lift, vertical * 33, 4, dt);
  flight.yaw += steer * (1.26 - flight.speed * 0.0045) * dt;
  flight.bank = damp(flight.bank, -steer * (0.22 + flight.speed * 0.0026), 5, dt);
  flight.pitch = damp(flight.pitch, -flight.lift * 0.012 + (accelerating ? 0.055 : 0), 4, dt);

  trial.set(
    flight.position.x + Math.sin(flight.yaw) * flight.speed * dt,
    MathUtils.clamp(flight.position.y + flight.lift * dt, floor, 430),
    flight.position.z - Math.cos(flight.yaw) * flight.speed * dt,
  );
  // shortcut: Tower bounds cover the full footprint and roof slab; rooftop obstacle flying would need individual mast and crown bounds.
  if ((!trial.equals(flight.position) && blocked?.(trial)) || buildings?.some(building => intersectsBuilding(trial, building, 5))) {
    flight.speed = 0;
    flight.lift = 0;
    flight.warning = 2.2;
    return;
  }
  flight.distance += flight.position.distanceTo(trial);
  flight.position.copy(trial);
}
