// Stage 4 — Drug journey (stylized). A paracetamol tablet travels through a see-through body along the
// waypoints in config.json, in order (mouth → stomach → small intestine → liver → bloodstream → brain).
// A gold trail shows the path so far; from the bloodstream on, small glowing dots flow toward the brain.
// The time is shared equally between the waypoints; captions come from config.json word for word.
import * as THREE from 'three';
import { createTextPanel, rgba, textOf } from '../core/text.js';
import { buildBody, materialsOf } from '../core/model.js';

const DOTS = 24;

export function createDrugStage({ config, colors, stage }) {
  const group = new THREE.Group();
  group.name = 'stage-drug';
  group.visible = false;

  // holder cancels the "seated" lowering so the body keeps its feet on the floor
  const holder = new THREE.Group();
  group.add(holder);
  const body = new THREE.Group();
  body.position.set(0, 0, -stage.distance);
  holder.add(body);

  // Waypoints in body coordinates. Until the model loads (or if it is missing) assume a model about
  // 1 m tall centred on its origin, like the prototype, so the journey still runs.
  const fallbackScale = stage.bodyHeight / 1.0;
  let toBody = (v) => v.clone().multiplyScalar(fallbackScale).add(new THREE.Vector3(0, 0.5 * fallbackScale, 0));
  const points = () => stage.waypoints.map((w) => toBody(new THREE.Vector3(...w.point)));
  let path = points();

  buildBody(config, { order: stage.showLayers, height: stage.bodyHeight }).then(({ root, groups, modelToRoot }) => {
    // see-through skin (set before it is first drawn, so no shader rebuild during the show)
    if (groups.skin) materialsOf(groups.skin).forEach((m) => { m.transparent = true; m.opacity *= stage.skinOpacity; });
    body.add(root);
    toBody = modelToRoot;
    path = points();
    drawTrail();
  }).catch((err) => {
    console.warn('[show] Stage 4: anatomy model not loaded, journey shown without the body:', err.message || err);
    // the operator is told on the start screen; guests just see the journey without the body
  });

  // ---- the tablet (bigger than life so it can be seen), always drawn on top ----
  const onTop = (m) => { m.depthTest = false; m.transparent = true; return m; };
  const tablet = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 24), onTop(new THREE.MeshBasicMaterial({ color: 0xffffff })));
  disc.rotation.x = Math.PI / 2;
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), onTop(new THREE.MeshBasicMaterial({ color: colors.gold, opacity: 0.35 })));
  tablet.add(glow, disc);
  tablet.renderOrder = 20;
  disc.renderOrder = glow.renderOrder = 20;
  body.add(tablet);

  // ---- gold trail of the path travelled so far: dots every 2 cm (a line would be 1 pixel wide in VR) ----
  const TRAIL_MAX = 400, TRAIL_STEP = 0.02;
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * TRAIL_MAX), 3));
  const trail = new THREE.Points(trailGeo, onTop(new THREE.PointsMaterial({ color: colors.gold, size: 0.012, sizeAttenuation: true })));
  trail.renderOrder = 19;
  trail.frustumCulled = false;
  body.add(trail);
  const seg = new THREE.Vector3();
  function drawTrail(upTo = 0, current = null) {
    const pts = path.slice(0, Math.max(0, Math.min(upTo, path.length - 1)) + 1);
    if (current) pts.push(current);
    const a = trailGeo.attributes.position;
    let n = 0;
    for (let i = 1; i < pts.length; i++) {
      const len = pts[i].distanceTo(pts[i - 1]);
      for (let d = 0; d < len && n < TRAIL_MAX; d += TRAIL_STEP) {
        seg.lerpVectors(pts[i - 1], pts[i], d / len);
        a.setXYZ(n++, seg.x, seg.y, seg.z);
      }
    }
    a.needsUpdate = true;
    trailGeo.setDrawRange(0, n);
  }

  // ---- glowing dots flowing from the bloodstream point to the brain ----
  const dots = [];
  const dotMat = onTop(new THREE.MeshBasicMaterial({ color: 0xff6b6b, opacity: 0.9 }));
  const dotGeo = new THREE.SphereGeometry(0.012, 8, 6);
  for (let i = 0; i < DOTS; i++) {
    const d = new THREE.Mesh(dotGeo, dotMat);
    d.renderOrder = 20;
    d.visible = false;
    dots.push({ mesh: d, offset: i / DOTS, side: new THREE.Vector3((Math.random() - 0.5) * 0.08, 0, (Math.random() - 0.5) * 0.08) });
    body.add(d);
  }
  const bloodIndex = stage.waypoints.findIndex((w) => w.id === 'bloodstream'); // -1: no dots

  const caption = createTextPanel({ widthM: 1.0, heightM: 0.5, px: 1300, background: rgba(colors.navy, 0.92), border: colors.gold });
  caption.position.set(0.78, 1.55, -stage.distance - 0.3);
  caption.rotation.y = -0.45;
  group.add(caption);

  let settings = { language: 'ar' };
  let time = 0, step = -1;
  const segment = () => stage.duration / stage.waypoints.length;

  function drawCaption() {
    const lang = settings.language;
    const w = stage.waypoints[step];
    caption.userData.setText([
      { text: textOf(stage.intro, lang), size: 0.1, color: '#ffffff', weight: 400 },
      w ? { text: `${step + 1}/${stage.waypoints.length} · ${textOf(w, lang)}`, size: 0.16, color: colors.gold, gap: 0.04 } : null,
    ], lang === 'ar' ? 'rtl' : 'ltr');
  }

  const smooth = (x) => x * x * (3 - 2 * x);
  const here = new THREE.Vector3();
  function place(t) {
    const seg = segment();
    const i = Math.min(stage.waypoints.length - 1, Math.floor(t / seg));
    const into = t - i * seg;
    // travel from the previous point during the first travelSeconds, then rest at the point
    const from = path[Math.max(0, i - 1)], to = path[i];
    const k = i === 0 ? 1 : smooth(Math.min(1, into / stage.travelSeconds));
    here.lerpVectors(from, to, k);
    tablet.position.copy(here);
    tablet.rotation.y = t * 1.5;
    if (i !== step) { step = i; drawCaption(); }
    drawTrail(k < 1 ? i - 1 : i, k < 1 ? here : null);
    // dots: from the bloodstream point on, flowing to the last point (the brain)
    const flowing = bloodIndex >= 0 && i >= bloodIndex && path.length > bloodIndex + 1;
    const a = path[Math.max(0, bloodIndex)], b = path[path.length - 1];
    dots.forEach((d) => {
      d.mesh.visible = flowing;
      if (!flowing) return;
      const f = (t * 0.35 + d.offset) % 1;
      d.mesh.position.lerpVectors(a, b, f).add(d.side);
    });
  }

  function reset() {
    time = 0;
    step = -1;
    place(0);
  }

  return {
    group,
    refresh(next) {
      settings = next;
      holder.position.y = settings.posture === 'seated' ? config.seatedOffset : 0;
      drawCaption();
    },
    enter() { group.visible = true; reset(); },
    exit() { group.visible = false; },
    preview() { group.visible = true; reset(); },
    update(dt) {
      if (!group.visible) return;
      time = Math.min(time + dt, stage.duration);
      place(time);
    },
  };
}
