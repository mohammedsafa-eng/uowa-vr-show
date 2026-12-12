// Stage 2 — Full body: a life-size body stands in front of the guest. Reaching toward it
// (a controller or hand moving into its outline) removes the outer layer: skin → muscles → bones → organs.
// Layers missing from the model are skipped. If nobody reaches, layers come off by themselves
// every autoPeelSeconds so the show keeps moving. On a computer, clicking the body does the same.
import * as THREE from 'three';
import { createTextPanel, rgba, textOf } from '../core/text.js';
import { buildBody, materialsOf } from '../core/model.js';

const FADE_SECONDS = 0.8;     // how long a layer takes to fade away
const COOLDOWN_SECONDS = 1.0; // minimum time between two peels

export function createBodyStage({ config, colors, stage, world }) {
  const group = new THREE.Group();
  group.name = 'stage-body';
  group.visible = false;

  // holder cancels the "seated" lowering so the body keeps its feet on the floor
  const holder = new THREE.Group();
  group.add(holder);
  const body = new THREE.Group();
  body.position.set(0, 0, -stage.distance);
  holder.add(body);

  // caption just above the body's head, so the guest sees it while looking at the body
  const caption = createTextPanel({ widthM: 0.95, heightM: 0.36, px: 1200, background: rgba(colors.navy, 0.92), border: colors.gold });
  caption.position.set(0, stage.bodyHeight + 0.32, -stage.distance - 0.5);
  group.add(caption);

  const layers = []; // outer to inner: { id, group, mats, base, opacity, state }
  let status = 'loading'; // then 'ready' or 'missing'
  let settings = { language: 'ar', posture: 'standing' };
  let sinceAction = 0, cooldown = 0;
  const outline = new THREE.Box3();

  buildBody(config, { order: stage.peelOrder, height: stage.bodyHeight, fadeable: true }).then(({ root, groups, order }) => {
    for (const id of order) {
      const mats = materialsOf(groups[id]);
      layers.push({ id, group: groups[id], mats, base: mats.map((m) => ({ opacity: m.opacity, depthWrite: m.depthWrite })), opacity: 1, state: 'shown' });
    }
    body.add(root);
    status = 'ready';
    reset();
  }).catch((err) => {
    console.warn('[show] Stage 2: anatomy model not loaded:', err.message || err);
    status = 'missing';
    draw();
  });

  // outermost layer still showing (the one the guest sees)
  const current = () => layers.find((l) => l.state === 'shown');

  function draw() {
    const lang = settings.language;
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    if (status === 'missing') {
      caption.userData.setText([{ text: textOf(stage.texts?.modelMissing, lang), size: 0.12, color: '#ffffff', weight: 400 }], dir);
      return;
    }
    const layer = current();
    const more = layer && layer !== layers[layers.length - 1];
    caption.userData.setText([
      { text: layer ? textOf(config.model.layerNames?.[layer.id], lang, layer.id) : textOf(stage.title, lang), size: 0.26, color: colors.gold },
      more ? { text: textOf(stage.texts?.reach, lang), size: 0.14, color: '#ffffff', weight: 400, gap: 0.04 } : null,
    ], dir);
  }

  function setLayerOpacity(layer, a) {
    layer.opacity = a;
    layer.mats.forEach((m, i) => {
      m.opacity = layer.base[i].opacity * a;
      m.depthWrite = a < 1 ? false : layer.base[i].depthWrite;
    });
    layer.group.visible = a > 0;
  }

  function reset() {
    layers.forEach((l) => { l.state = 'shown'; setLayerOpacity(l, 1); });
    sinceAction = 0;
    cooldown = 0;
    reachers.forEach((r) => { r.inside = true; }); // a hand already inside must leave first
    updateOutline();
    draw();
  }

  function updateOutline() {
    if (status !== 'ready') return;
    group.updateMatrixWorld(true);
    outline.setFromObject(body).expandByScalar(stage.reachMargin);
  }

  // Remove the outer layer (never the last one).
  function peel() {
    if (status !== 'ready' || cooldown > 0) return false;
    const layer = current();
    if (!layer || layer === layers[layers.length - 1]) return false;
    layer.state = 'fading';
    sinceAction = 0;
    cooldown = COOLDOWN_SECONDS;
    draw();
    return true;
  }

  // ---- reaching with controllers or hands (headset) ----
  // A peel happens when a hand ENTERS the outline: it must come out again before the next one.
  const reachers = [0, 1].map((i) => {
    const c = world.renderer.xr.getController(i);
    const r = { controller: c, gamepad: null, inside: true };
    c.addEventListener('connected', (e) => { r.gamepad = e.data && e.data.gamepad; });
    c.addEventListener('disconnected', () => { r.gamepad = null; r.inside = true; });
    return r;
  });
  function checkReach() {
    if (!world.renderer.xr.isPresenting) return;
    for (const r of reachers) {
      const c = r.controller;
      if (!c.visible) { r.inside = true; continue; } // tracking lost: ignore until seen outside again
      const inside = outline.containsPoint(c.position); // pose in the room (controllers are not parented)
      if (inside && !r.inside && peel()) {
        const h = r.gamepad && r.gamepad.hapticActuators && r.gamepad.hapticActuators[0];
        if (h && h.pulse) Promise.resolve(h.pulse(0.8, 120)).catch(() => {});
      }
      r.inside = inside;
    }
  }

  // ---- clicking the body (computer, for testing) ----
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const down = { x: 0, y: 0 };
  const canvas = world.renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => { down.x = e.clientX; down.y = e.clientY; });
  canvas.addEventListener('pointerup', (e) => {
    if (!group.visible || status !== 'ready' || world.renderer.xr.isPresenting) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return; // a drag to look around, not a click
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, world.camera);
    const visible = layers.filter((l) => l.group.visible).map((l) => l.group);
    if (ray.intersectObjects(visible, true).length) peel();
  });

  return {
    group,
    refresh(next) {
      settings = next;
      holder.position.y = settings.posture === 'seated' ? config.seatedOffset : 0;
      draw();
    },
    // called by main.js after the stage's height offset has been applied
    placed() { updateOutline(); },
    enter() { group.visible = true; reset(); },
    exit() { group.visible = false; },
    preview() { group.visible = true; reset(); },
    update(dt) {
      if (!group.visible || status !== 'ready') return;
      cooldown = Math.max(0, cooldown - dt);
      for (const l of layers) {
        if (l.state !== 'fading') continue;
        setLayerOpacity(l, Math.max(0, l.opacity - dt / FADE_SECONDS));
        if (l.opacity <= 0) { l.state = 'gone'; draw(); }
      }
      checkReach();
      sinceAction += dt;
      if (stage.autoPeelSeconds > 0 && sinceAction >= stage.autoPeelSeconds) peel();
    },
  };
}
