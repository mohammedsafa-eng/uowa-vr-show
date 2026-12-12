// Stage 3 — Inside the heart (stylized). The heart appears small in front of the guest and grows toward
// them; a short fade then places the guest inside the room-size heart (so its wall never sweeps through
// their head). The floor stays visible as a steady reference for comfort. It beats with a stylized "double pulse", and a stylized valve opens and
// closes in front of the guest. Captions come from config.json by time. Nothing here is a medical model:
// the beat length and the valve are display choices (see config.json "_beatNote").
import * as THREE from 'three';
import { createTextPanel, rgba, textOf } from '../core/text.js';
import { loadAnatomyModel, cloneNode } from '../core/model.js';

const SMALL_SIZE = 0.35;                      // metres, before growing
const APPROACH_SIZE = 1.4;                    // metres, size reached in front of the guest before the fade
const SMALL_POS = new THREE.Vector3(0, 1.6, -1.1);
const ROOM_POS = new THREE.Vector3(0, 1.6, 0); // centred on the guest's head (standing)

export function createHeartStage({ config, colors, stage, world }) {
  const group = new THREE.Group();
  group.name = 'stage-heart';
  group.visible = false;

  const pivot = new THREE.Group(); // the heart is centred on this point and scaled through it
  group.add(pivot);
  let heart = null, heartSize = 1; // heartSize: largest side of the heart's box before scaling

  function useHeart(object) {
    const box = new THREE.Box3().setFromObject(object);
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    object.position.sub(c); // centre it on the pivot
    heartSize = Math.max(size.x, size.y, size.z) || 1;
    object.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        m.transparent = false; // the heart never fades; solid draws correctly from inside
        m.side = THREE.DoubleSide; // seen from inside once it has grown around the guest
        if (m.emissive) { m.emissive.copy(m.color || new THREE.Color(0x9b1b30)).multiplyScalar(0.25); }
      }
    });
    heart = object;
    pivot.add(heart);
    place(time);
  }

  loadAnatomyModel(config).then(({ layers }) => {
    const want = String(stage.heartPart || 'heart').toLowerCase();
    const node = Object.values(layers).flat().find((n) => n.name.toLowerCase().includes(want));
    if (!node) throw new Error('no part named like "' + want + '"');
    useHeart(cloneNode(node));
  }).catch((err) => {
    console.warn('[show] Stage 3: using the stylized heart shape:', err.message || err);
    useHeart(stylizedHeart());
  });

  // ---- stylized valve: a ring with flaps that open and close with the beat ----
  const valve = new THREE.Group();
  valve.position.set(0, 1.6, -2.2);
  group.add(valve);
  const flesh = new THREE.MeshStandardMaterial({ color: 0xc9545f, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x3a0d12 });
  valve.add(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.06, 10, 48), flesh));
  const flaps = [];
  const FLAPS = 3;
  for (let i = 0; i < FLAPS; i++) {
    const hinge = new THREE.Group(); // turns about the ring edge
    hinge.rotation.z = (i / FLAPS) * Math.PI * 2;
    const arm = new THREE.Group();
    arm.position.y = 0.48; // at the ring
    hinge.add(arm);
    const shape = new THREE.Shape();
    const half = Math.sin(Math.PI / FLAPS) * 0.48;
    shape.moveTo(-half, 0);
    shape.quadraticCurveTo(0, -0.12, half, 0);
    shape.lineTo(0, -0.47);
    shape.lineTo(-half, 0);
    const flap = new THREE.Mesh(new THREE.ShapeGeometry(shape, 8), flesh);
    arm.add(flap);
    flaps.push(arm);
    valve.add(hinge);
  }

  const caption = createTextPanel({ widthM: 1.3, heightM: 0.3, px: 1400, background: rgba(colors.navy, 0.9), border: colors.gold });
  caption.position.set(0, 1.05, -1.4); // below the small heart, inside the grown one
  group.add(caption);

  let settings = { language: 'ar' };
  let time = 0, shownCaption = -1;
  const captions = (stage.captions || []).slice().sort((a, b) => a.at - b.at);

  function drawCaption(i) {
    shownCaption = i;
    const c = captions[i];
    const lang = settings.language;
    caption.userData.setText([{ text: c ? textOf(c, lang) : textOf(stage.title, lang), size: 0.4, color: colors.gold }], lang === 'ar' ? 'rtl' : 'ltr');
  }

  const smooth = (x) => x * x * (3 - 2 * x);
  // stylized double pulse ("lub-dub") between 0 and 1 within one beat
  function pulse(t) {
    const beat = Math.max(0.3, stage.beatSeconds || 1);
    const p = (t % beat) / beat;
    const bump = (from, to) => (p >= from && p <= to ? Math.sin(((p - from) / (to - from)) * Math.PI) : 0);
    return Math.max(bump(0, 0.16), 0.6 * bump(0.24, 0.38));
  }

  const growSeconds = () => Math.max(0.1, stage.growSeconds || 0);
  const grownAt = () => stage.growAt + growSeconds();
  let inside = false, insideRequested = false;
  function place(t) {
    if (!heart) return;
    if (inside) {
      pivot.position.copy(ROOM_POS);
      // a gentle pulse only: the whole room moving a lot is uncomfortable
      pivot.scale.setScalar((stage.roomSize / heartSize) * (1 + 0.008 * pulse(t)));
      return;
    }
    const g = smooth(THREE.MathUtils.clamp((t - stage.growAt) / growSeconds(), 0, 1));
    const size = THREE.MathUtils.lerp(SMALL_SIZE, APPROACH_SIZE, g);
    pivot.position.copy(SMALL_POS);
    pivot.scale.setScalar((size / heartSize) * (1 + 0.035 * pulse(t)));
  }
  function goInside() {
    inside = true;
    valve.scale.setScalar(1);
    showHall(false);
    place(time);
  }

  // Inside the heart the hall's walls, pillars and ceiling are hidden; the floor stays (steady reference).
  const showHall = (on) => {
    if (world && world.hall) world.hall.children.forEach((c) => { c.visible = on || c.name.startsWith('floor'); });
  };

  function reset() {
    time = 0;
    inside = insideRequested = false;
    valve.scale.setScalar(0.001); // drawn (tiny) from the start, so its look is ready before it is needed
    showHall(true);
    place(0);
    drawCaption(captions.length ? 0 : -1);
  }

  return {
    group,
    refresh(next) { settings = next; drawCaption(shownCaption); },
    enter() { group.visible = true; reset(); },
    exit() { group.visible = false; showHall(true); },
    preview() { group.visible = true; reset(); },
    update(dt) {
      if (!group.visible) return;
      time += dt;
      if (!insideRequested && time >= grownAt()) {
        insideRequested = true;
        if (world && world.fader) world.fader.run(goInside, 'heart'); else goInside();
      }
      place(time);
      if (inside) {
        const open = pulse(time); // flaps open with each pulse
        flaps.forEach((arm) => { arm.rotation.x = -open * 1.1; });
      }
      let i = -1;
      captions.forEach((c, k) => { if (time >= c.at) i = k; });
      if (i !== shownCaption) drawCaption(i);
    },
  };
}

// A rounded heart-like shape (stylized), used only when the model has no heart part.
function stylizedHeart() {
  const geo = new THREE.SphereGeometry(0.5, 48, 32);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const narrow = v.y < 0 ? 1 + v.y * 1.1 : 1; // narrows toward the bottom tip
    const lobes = v.y > 0.2 ? 1 + 0.12 * Math.abs(Math.sin(Math.atan2(v.z, v.x) * 2)) : 1;
    v.x *= narrow * lobes;
    v.z *= narrow * 0.85;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0x9b1b30, roughness: 0.55, side: THREE.DoubleSide, emissive: 0x2a0509 });
  return new THREE.Mesh(geo, mat);
}
