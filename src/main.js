import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RayLightingPass } from './ray-lighting.js';
import { installSkyProbe } from './surface-materials.js';
import { createRegionalCity } from './regional-scene.js';
import { districtAt, plan, unit } from './regional-plan.js';
import { navigation, installAtlas } from './regional-map.js';
import { advanceFlight, nearestStation, newFlight, surveyFlight } from './regional-flight.js';
import { createCraft } from './craft.js';
import './style.css';

const element = id => document.getElementById(id);
const game = element('game');
const canvas = element('view');
const menu = element('menu');
const hud = document.querySelector('.hud');
const touch = element('touch');
const exploreButton = element('explore');
const tourButton = element('tour');
const atlasButton = element('atlas-open');
const landmarkText = element('landmark-name');
const cameraButton = element('camera');
const pauseButton = element('pause');
const lightingButton = element('lighting');
const restartButton = element('restart');
const recoverButton = element('recover');
const modeButton = element('mode');
const map = element('map');
const drawNavigation=navigation(map);

const keyMap = new Map(Object.entries({
  KeyW: 'throttle', ArrowUp: 'throttle', KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'rise', KeyE: 'rise', ControlLeft: 'sink', ControlRight: 'sink', KeyQ: 'sink',
  ShiftLeft: 'boost', ShiftRight: 'boost',
}));
const pressed = new Set();
const fingers = new Map();
const inputs = new Set();
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const desiredCamera = new THREE.Vector3();
const desiredTarget = new THREE.Vector3();
const target = new THREE.Vector3();
const origin = new THREE.Vector3();
const pace = 1 / 120;
let renderer, scene, camera, composer, city, craft, rayPass;
let status = 'ready';
let flight = surveyFlight();
let guided = false;
let noseCamera = false;
let lookYaw = 0;
let lookPitch = 0;
let lookTouch;
let snapCamera = true;
let time = 0;
let width = 1, height = 1;
let last = 0, accumulator = 0, nextHud = 0;
let displayedDistrict;



function clearInput() {
  pressed.clear();
  fingers.clear();
  inputs.clear();
  lookTouch = undefined;
}

function setStatus(value) {
  status = value;
  game.dataset.mode = value;
  const flying = value === 'flying';
  const paused = value === 'paused';
  menu.hidden = flying;
  hud.hidden = !flying;
  pauseButton.hidden = cameraButton.hidden = !flying;
  restartButton.hidden = !paused;
  tourButton.hidden = paused;
  touch.hidden = !flying || guided;
  exploreButton.firstElementChild.textContent = paused
    ? (guided ? 'Resume guided flight' : 'Resume free flight') : 'Explore Meridian';
  element('launch-title').innerHTML = paused ? 'FLIGHT<span> PAUSED</span>' : 'CYBER<span> ROADS</span>';
  element('menu-copy').textContent = paused ? 'Resume from here or restart above the river crossing.' : 'Follow the elevated expressway across the river, or turn inland along a skytrain line.';
  element('state').textContent = paused ? 'Flight paused' : flying ? (guided ? 'Guided flight' : 'Free flight') : 'System ready';
  element('map-title').textContent = guided ? 'Flight route' : 'Navigation';
  modeButton.lastChild.textContent = guided ? ' Take control' : ' Join guided flight';
  recoverButton.hidden = guided;
  game.classList.toggle('guided', guided);
  clearInput();
  accumulator = 0;
  nextHud = 0;
  if (paused) exploreButton.focus({ preventScroll: true });
}

function recoverToLane() {
  const distance = flight.distance;
  flight = newFlight(nearestStation([flight.position.x,flight.position.z]));
  flight.distance = distance;
  snapCamera = true;
  nextHud = 0;
}

function startFlight(useGuide, restart = false) {
  if (!renderer) return;
  if (restart) {
    flight = useGuide ? newFlight() : surveyFlight();
    snapCamera = true;
    noseCamera = false;
  } else if (status === 'ready') {
    if(useGuide) recoverToLane();
    snapCamera = true;
  } else if (useGuide && !guided) {
    recoverToLane();
  }
  guided = useGuide;
  lookYaw = lookPitch = 0;
  setStatus('flying');
  canvas.focus({ preventScroll: true });
  cameraButton.setAttribute('aria-label', noseCamera ? 'Switch to chase view' : 'Switch to nose view');
}

function setRayLighting(enabled) {
  if (!rayPass) return;
  rayPass.enabled=rayPass.raysEnabled=enabled;
  lightingButton.setAttribute('aria-pressed',String(enabled));
}

lightingButton.addEventListener('click',()=>setRayLighting(!rayPass?.raysEnabled));

function changeCamera() {
  if (status !== 'flying') return;
  noseCamera = !noseCamera;
  cameraButton.setAttribute('aria-label', noseCamera ? 'Switch to chase view' : 'Switch to nose view');
  lookYaw = lookPitch = 0;
  snapCamera = true;
}

exploreButton.addEventListener('click', () => startFlight(guided));
tourButton.addEventListener('click', () => startFlight(true));
const openAtlas=installAtlas(atlasButton,()=>{
  if(status==='flying') setStatus('paused');
},district=>{
  if(!renderer) return;
  flight=surveyFlight(district);
  noseCamera=false; snapCamera=true;
  startFlight(false);
},()=>flight.position);
element('atlas-menu').onclick=openAtlas;
restartButton.addEventListener('click', () => startFlight(guided, true));
cameraButton.addEventListener('click', changeCamera);
pauseButton.addEventListener('click', () => setStatus('paused'));
recoverButton.addEventListener('click', () => {
  flight.position.y=Math.max(flight.position.y,95,(city?.roofAt(flight.position.x,flight.position.z)??0)+12);flight.speed=flight.lift=flight.pitch=flight.bank=0;
  snapCamera=true;
  canvas.focus({ preventScroll: true });
});
modeButton.addEventListener('click', () => startFlight(!guided));

addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.target instanceof HTMLButtonElement && event.code === 'Space') return;
  if(element('atlas').open) return;
  if (!event.repeat && event.code === 'KeyM') { openAtlas();return; }
  if (!event.repeat && event.code === 'Escape') {
    if (status === 'flying') setStatus('paused');
    else if (status === 'paused') startFlight(guided);
  }
  if (status !== 'flying') return;
  if (!event.repeat) {
    if (event.code === 'KeyC') changeCamera();
    if (event.code === 'KeyV') startFlight(!guided);
    if (event.code === 'KeyR' && !guided) recoverToLane();
  }
  if (keyMap.has(event.code)) {
    event.preventDefault();
    pressed.add(event.code);
  }
});
addEventListener('keyup', event => pressed.delete(event.code));
addEventListener('blur', clearInput);
document.addEventListener('visibilitychange', () => {
  last = 0;
  if (document.hidden && status === 'flying') setStatus('paused');
});

for (const button of touch.querySelectorAll('button')) {
  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, button.dataset.input);
  });
  for (const action of ['lostpointercapture', 'pointerup', 'pointercancel']) {
    button.addEventListener(action, event => fingers.delete(event.pointerId));
  }
}

canvas.addEventListener('pointerdown', event => {
  if (status !== 'flying') return;
  lookTouch = { id: event.pointerId, x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (lookTouch?.id !== event.pointerId) return;
  lookYaw = THREE.MathUtils.clamp(lookYaw - (event.clientX - lookTouch.x) * .007, -2.4, 2.4);
  lookPitch = THREE.MathUtils.clamp(lookPitch + (event.clientY - lookTouch.y) * .004, -.39, .56);
  lookTouch.x = event.clientX;
  lookTouch.y = event.clientY;
});
canvas.addEventListener('lostpointercapture', () => { lookTouch = undefined; });

function updateHud() {
  const {position}=flight;
  const district=districtAt(position.x,position.z);
  if (district!==displayedDistrict || !element('sector').dataset.ready) {
    displayedDistrict=district;
    element('sector').dataset.ready='true';
    const name=district?.name??(plan.water.wet(position.x/unit,position.z/unit)==='canal'?'Meridian Canal':'Meridian River');
    element('map-sector').textContent=element('sector').textContent=name;
    element('sector-description').textContent=district?.frontageKind?district.frontageKind+' frontage':district?'Inland district':'Open water';
    landmarkText.hidden=true;
  }
  element('map-detail').textContent=guided?'District circuit':'City map';
  element('speed').textContent=String(Math.round(flight.speed*3.6)).padStart(3,'0');
  element('altitude').textContent=String(Math.round(position.y)).padStart(3,'0');
  element('warning').hidden=!(flight.warning>0);
  drawNavigation(flight,guided);
}

function resize() {
  width = canvas.clientWidth || 1;
  height = canvas.clientHeight || 1;
  const pixelRatio = Math.min(devicePixelRatio, 1.42, Math.sqrt(1_900_000 / (width * height)));
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function updateCamera(dt) {
  if (lookTouch === undefined && status === 'flying') {
    lookYaw = THREE.MathUtils.damp(lookYaw, 0, .9, dt);
    lookPitch = THREE.MathUtils.damp(lookPitch, 0, .9, dt);
  }
  const opening = status === 'ready';
  const heading = flight.yaw;
  const eyeHeight = noseCamera ? 2 : 8.1 + flight.speed * .036;
  const distance = noseCamera ? -6.6 : (opening ? 26 : 24) + flight.speed * .11;
  const panorama = opening ? .08 : 0;
  const orbit = heading + lookYaw + panorama;
  const orbitHeight = Math.max(1, eyeHeight + lookPitch * 28);
  desiredCamera.set(
    flight.position.x - origin.x - Math.sin(orbit) * distance,
    Math.max(7, flight.position.y + orbitHeight),
    flight.position.z - origin.z + Math.cos(orbit) * distance,
  );
  // Pull the chase camera in when a wall lies between it and the hovercar.
  if(!noseCamera){
    const craftX=flight.position.x-origin.x,craftZ=flight.position.z-origin.z;
    for(let step=1;step<=6;step++){
      const t=step/6,wx=flight.position.x+(desiredCamera.x-craftX)*t;
      const wz=flight.position.z+(desiredCamera.z-craftZ)*t,y=THREE.MathUtils.lerp(flight.position.y,desiredCamera.y,t);
      if(city.roofAt(wx,wz,y,1)){
        const f=(step-1)/6;
        desiredCamera.set(THREE.MathUtils.lerp(craftX,desiredCamera.x,f),
          THREE.MathUtils.lerp(flight.position.y+2,desiredCamera.y,f),THREE.MathUtils.lerp(craftZ,desiredCamera.z,f));
        break;
      }
    }
  }
  const ahead = noseCamera ? 53 : (opening ? 24 : 25) + flight.speed * .22;
  const lookDirection = noseCamera ? heading + lookYaw : heading + lookYaw * .22 + panorama;
  desiredTarget.set(
    flight.position.x - origin.x + Math.sin(lookDirection) * ahead,
    flight.position.y + (noseCamera ? 2 + lookPitch * 28 : -17 + lookPitch * 6),
    flight.position.z - origin.z - Math.cos(lookDirection) * ahead,
  );

  if (snapCamera) {
    camera.position.copy(desiredCamera);
    target.copy(desiredTarget);
    snapCamera = false;
  } else {
    const smoothing = 1 - Math.exp(-dt * (noseCamera ? 15 : 7));
    camera.position.lerp(desiredCamera, smoothing);
    if(city.roofAt(camera.position.x+origin.x,camera.position.z+origin.z,camera.position.y,1))camera.position.copy(desiredCamera);
    target.lerp(desiredTarget, smoothing);
  }
  const offsetX = opening && width > 960 ? -width * .025 : 0;
  const offsetY = opening && width <= 760 ? height * .13 : 0;
  if (camera.view?.offsetX !== offsetX || camera.view?.offsetY !== offsetY || camera.view?.width !== width || camera.view?.height !== height) {
    camera.setViewOffset(width, height, offsetX, offsetY, width, height);
  }
  camera.lookAt(target);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = last === 0 ? 0 : Math.min(.05, (now - last) / 1000);
  last = now;
  if (!(reduceMotion.matches && status !== 'flying')) time += dt;
  if (status === 'flying') {
    inputs.clear();
    for (const code of pressed) inputs.add(keyMap.get(code));
    for (const input of fingers.values()) inputs.add(input);
    accumulator += dt;
    while (accumulator >= pace) {
      advanceFlight(flight, inputs, guided, pace,city.blocked,city.roofAt);
      accumulator -= pace;
    }
  }
  const ox=origin.x,oz=origin.z;
  city(time,flight.position);
  camera.position.x+=ox-origin.x;camera.position.z+=oz-origin.z;
  target.x+=ox-origin.x;target.z+=oz-origin.z;
  if (now >= nextHud) {
    nextHud = now + 90;
    updateHud();
  }
  craft.group.visible = !noseCamera;
  craft.update(flight, time, !guided && inputs.has('boost') && inputs.has('throttle'));
  craft.group.position.sub(origin);
  updateCamera(dt);

  rayPass.clock.value = time;
  composer.render();
}

function boot() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.17;
    scene = new THREE.Scene();
    scene.background=new THREE.Color('#acbdc0');
    scene.fog = new THREE.FogExp2('#acbdc0', .00037);
    camera = new THREE.PerspectiveCamera(61, 1, .25, 7400);
    const fill = new THREE.HemisphereLight('#a8c2d6', '#574941', 1.17);
    const rim = new THREE.DirectionalLight('#e8b99c', 1.14);
    rim.position.set(-3, 5, -6);
    const front = new THREE.DirectionalLight('#80b6c6', .67);
    front.position.set(4, 2.4, 7);
    scene.add(fill, rim, front);
    const hdr=renderer.extensions.has('EXT_color_buffer_float');
    if (hdr) installSkyProbe(renderer,scene);
    city = createRegionalCity(scene,origin);
    craft = createCraft(scene);



    const target=new THREE.WebGLRenderTarget(1,1,{type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType});
    target.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
    composer = new EffectComposer(renderer,target);
    const render = new RenderPass(scene, camera);
    const bloom = new UnrealBloomPass(new THREE.Vector2(), .51, .52, .98);
    composer.addPass(render);
    rayPass=new RayLightingPass(scene,camera,()=>[],hdr,origin);
    rayPass.enabled=false;
    composer.addPass(rayPass);
    if (hdr) {
      lightingButton.hidden=false;
      setRayLighting(false);
      composer.addPass(bloom);
    }
    composer.addPass(new OutputPass());
    addEventListener('resize', resize);
    resize();
    setStatus('ready');
    requestAnimationFrame(frame);
  } catch (error) {
    console.error(error);
    renderer = null;
    game.dataset.mode = 'unsupported';
    const notice = element('unsupported');
    notice.textContent = 'The 3D view requires WebGL 2. Try a browser with hardware acceleration enabled.';
    notice.hidden = false;
    exploreButton.disabled = tourButton.disabled = atlasButton.disabled = true;
    element('state').textContent = '3D view unavailable';
  }
}

boot();
