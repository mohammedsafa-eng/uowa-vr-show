// Renderer, camera, Enter VR button, desktop mouse look, and the shared virtual hall.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';

export const EYE_HEIGHT = 1.6; // metres, used for the desktop camera only

export function createWorld(container, colors) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  renderer.xr.setFoveation(1); // fixed foveation helps Quest 2 keep 72 fps
  container.appendChild(renderer.domElement);
  const vrElement = VRButton.createButton(renderer);
  document.body.appendChild(vrElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(colors.navy).multiplyScalar(0.45);
  scene.fog = new THREE.Fog(scene.background, 9, 22);

  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 60);
  camera.position.set(0, EYE_HEIGHT, 0);

  // Desktop: drag with the mouse to look around (camera stays where a guest would stand).
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, EYE_HEIGHT, -0.01);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.rotateSpeed = -0.35;
  controls.update();

  renderer.xr.addEventListener('sessionstart', () => { controls.enabled = false; });
  renderer.xr.addEventListener('sessionend', () => {
    controls.enabled = true;
    placeDesktopCamera();
  });

  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1a2540, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(2, 6, 3);
  scene.add(sun);

  const hall = buildHall(colors);
  scene.add(hall);

  // The camera is in the scene so the fade sphere (its child) follows the guest's head.
  scene.add(camera);
  const fader = createFader(camera);

  // Desktop camera height: lower for a seated guest (the headset uses its real height).
  let eyeHeight = EYE_HEIGHT;
  function placeDesktopCamera() {
    camera.position.set(0, eyeHeight, 0);
    controls.target.set(0, eyeHeight, -0.01);
    controls.update();
  }
  function setEyeHeight(h) {
    eyeHeight = h;
    if (!renderer.xr.isPresenting) placeDesktopCamera();
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const updaters = new Set();
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    const t = clock.elapsedTime;
    fader.update(dt);
    for (const fn of updaters) fn(dt, t);
    renderer.render(scene, camera);
  });

  // Can this browser enter VR? (false on a normal computer without a headset)
  const xrSupported = navigator.xr
    ? navigator.xr.isSessionSupported('immersive-vr').catch(() => false)
    : Promise.resolve(false);

  return { renderer, scene, camera, controls, hall, fader, xrSupported, setEyeHeight, vrElement, onUpdate: (fn) => updaters.add(fn) };
}

// Short fade to black and back. run(fn, key) calls fn() while the view is dark; each key keeps only
// its latest fn (the stage change uses 'stage', so quick button presses show only the last stage).
const FADE_HALF_SECONDS = 0.35;
function createFader(camera) {
  const material = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), material);
  sphere.renderOrder = 999;
  sphere.visible = false;
  sphere.frustumCulled = false;
  camera.add(sphere);

  let phase = 'idle', opacity = 0;
  const pending = new Map();
  return {
    run(fn, key = 'stage') {
      pending.set(key, fn);
      if (phase !== 'out') phase = 'out';
    },
    update(dt) {
      if (phase === 'out') {
        opacity = Math.min(1, opacity + dt / FADE_HALF_SECONDS);
        if (opacity >= 1) {
          const fns = [...pending.values()];
          pending.clear();
          phase = 'in';
          fns.forEach((f) => f());
        }
      } else if (phase === 'in') {
        opacity = Math.max(0, opacity - dt / FADE_HALF_SECONDS);
        if (opacity <= 0) phase = 'idle';
      }
      material.opacity = opacity;
      sphere.visible = opacity > 0;
    },
  };
}

// A round hall in university colours. Low triangle count (well under 5k).
function buildHall(colors) {
  const navy = new THREE.Color(colors.navy);
  const gold = new THREE.Color(colors.gold);
  const g = new THREE.Group();
  g.name = 'hall';

  const R = 8, H = 5;

  // Floor and ceiling are squares (their corners hide behind the round wall). A disc would put its
  // centre point exactly under/over the guest, which some renderers draw with a wrong depth.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(R * 2, R * 2),
    new THREE.MeshStandardMaterial({ color: navy.clone().multiplyScalar(0.7), roughness: 0.55, metalness: 0.1 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.name = 'floor';
  g.add(floor);

  const goldMat = new THREE.MeshStandardMaterial({ color: gold, roughness: 0.35, metalness: 0.6, emissive: gold, emissiveIntensity: 0.15 });

  // gold rings on the floor around the guest
  for (const [inner, outer] of [[1.15, 1.22], [2.6, 2.66]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 64), goldMat);
    ring.name = 'floor-ring';
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    g.add(ring);
  }

  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(R, R, H, 64, 1, true),
    new THREE.MeshStandardMaterial({ color: navy, roughness: 0.8, side: THREE.BackSide })
  );
  wall.position.y = H / 2;
  g.add(wall);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(R * 2, R * 2),
    new THREE.MeshStandardMaterial({ color: navy.clone().multiplyScalar(0.6), roughness: 0.9 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = H;
  g.add(ceiling);

  // gold trims where the wall meets floor and ceiling
  for (const y of [0.12, H - 0.25]) {
    const trim = new THREE.Mesh(new THREE.TorusGeometry(R - 0.05, 0.05, 6, 96), goldMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = y;
    g.add(trim);
  }

  // slim columns around the hall
  const colGeo = new THREE.CylinderGeometry(0.12, 0.14, H, 12, 1, true);
  const colMat = new THREE.MeshStandardMaterial({ color: navy.clone().lerp(new THREE.Color('#ffffff'), 0.12), roughness: 0.6 });
  const capGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.12, 12);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
    const x = Math.sin(a) * (R - 0.6), z = Math.cos(a) * (R - 0.6);
    const col = new THREE.Mesh(colGeo, colMat);
    col.position.set(x, H / 2, z);
    g.add(col);
    for (const y of [0.06, H - 0.06]) {
      const cap = new THREE.Mesh(capGeo, goldMat);
      cap.position.set(x, y, z);
      g.add(cap);
    }
  }

  return g;
}

export function countTriangles(object) {
  let tris = 0;
  object.traverseVisible((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry;
    tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
  });
  return Math.round(tris);
}
