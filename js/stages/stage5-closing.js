// Stage 5 — Closing. The whole body returns, turning slowly; the logo and thank-you message appear,
// then the colleges (left) and the achievements (right), all word for word from config.json,
// with the BodyParts3D attribution below.
import * as THREE from 'three';
import { createTextPanel, rgba, textOf, fill, logoCard } from '../core/text.js';
import { buildBody } from '../core/model.js';

const FADE_SECONDS = 1.2;

export function createClosingStage({ config, colors, stage }) {
  const group = new THREE.Group();
  group.name = 'stage-closing';
  group.visible = false;

  // ---- the whole body, turning slowly on a gold ring (stays on the floor when seated) ----
  const holder = new THREE.Group();
  group.add(holder);
  const turntable = new THREE.Group();
  turntable.position.set(0, 0, -stage.distance);
  holder.add(turntable);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.48, 48), new THREE.MeshBasicMaterial({ color: colors.gold, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  turntable.add(ring);
  buildBody(config, { order: config.stages.find((s) => s.id === 'body')?.peelOrder || config.model.layers, height: stage.bodyHeight })
    .then(({ root }) => turntable.add(root))
    .catch((err) => {
      console.warn('[show] Stage 5: anatomy model not loaded, closing shown without the body:', err.message || err);
      ring.visible = false; // no empty ring when there is no body
    });

  // ---- logo above the thank-you panel ----
  const logoHolder = new THREE.Group();
  logoHolder.position.set(0, 2.55, -stage.distance - 0.2);
  group.add(logoHolder);
  new THREE.TextureLoader().load(config.university.logo, (tex) => {
    const card = logoCard(tex.image, colors.gold);
    tex.dispose();
    const h = 0.55;
    logoHolder.add(new THREE.Mesh(new THREE.PlaneGeometry(h * card.width / card.height, h), new THREE.MeshBasicMaterial({ map: card.texture, transparent: true })));
  }, undefined, () => { /* stage 1 already tells the operator the logo is missing */ });

  const panel = (w, h, px) => createTextPanel({ widthM: w, heightM: h, px, background: rgba(colors.navy, 0.92), border: colors.gold });
  const thanks = panel(1.4, 0.4, 1600);
  thanks.position.set(0, 2.05, -stage.distance - 0.2);
  group.add(thanks);

  // side panels: large and closer (about 2.4 m away, 38° to each side) so the lists can be read
  const colleges = panel(1.7, 1.8, 1500);
  colleges.position.set(-1.5, 1.45, -stage.distance + 0.7);
  colleges.rotation.y = 0.65;
  group.add(colleges);

  const achievements = panel(1.7, 1.8, 1500);
  achievements.position.set(1.5, 1.45, -stage.distance + 0.7);
  achievements.rotation.y = -0.65;
  group.add(achievements);

  // attribution under the thank-you panel, above the body's head
  const attribution = createTextPanel({ widthM: 1.9, heightM: 0.2, px: 1900, background: rgba(colors.navy, 0.85) });
  attribution.position.set(0, 1.72, -stage.distance - 0.2);
  group.add(attribution);

  let settings = { language: 'ar', delegationName: '' };
  let time = 0;

  function draw() {
    const lang = settings.language;
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    const values = { delegationName: settings.delegationName };
    thanks.userData.setText([
      { text: fill(textOf(config.texts.thankYou, lang), values), size: 0.22, color: colors.gold },
      { text: textOf(config.university.name, lang), size: 0.15, color: '#ffffff', weight: 400, gap: 0.03 },
    ], dir);

    colleges.userData.setText([
      { text: textOf(stage.texts?.colleges, lang), size: 0.075, color: colors.gold },
      ...config.colleges.map((c, i) => ({ text: `${i + 1}. ${textOf(c, lang)}`, size: 0.042, color: '#ffffff', weight: 400, gap: i === 0 ? 0.02 : 0 })),
    ], dir);

    achievements.userData.setText([
      { text: textOf(stage.texts?.achievements, lang), size: 0.075, color: colors.gold },
      ...config.achievements.flatMap((a, i) => [
        { text: `${i + 1}. ${textOf(a, lang)}`, size: 0.042, color: '#ffffff', weight: 700, gap: 0.02 },
        // the detail line (ranking field and band) is given in English only; it is shown in both
        // languages so Arabic guests see the same qualified claim
        a.detail ? { text: `(${a.detail})`, size: 0.034, color: '#d9dcea', weight: 400, dir: 'ltr' } : null,
        a.names ? { text: a.names.join(', '), size: 0.034, color: '#d9dcea', weight: 400, dir: 'ltr' } : null,
      ]),
    ], dir);

    attribution.userData.setText([{ text: config.texts.attribution, size: 0.38, color: '#d9dcea', weight: 400 }], 'ltr');
  }

  // fade a panel in from its start time. It is drawn (invisible) from the start of the stage, so its
  // texture is sent to the headset's graphics memory during the dark fade, not in the middle of the stage.
  const fadeIn = (mesh, start) => {
    mesh.material.opacity = THREE.MathUtils.clamp((time - start) / FADE_SECONDS, 0, 1);
  };

  function show() {
    fadeIn(thanks, 0);
    fadeIn(colleges, stage.collegesAt);
    fadeIn(achievements, stage.achievementsAt);
    fadeIn(attribution, 0);
    logoHolder.children.forEach((m) => { m.material.opacity = THREE.MathUtils.clamp(time / FADE_SECONDS, 0, 1); });
  }

  function reset() { time = 0; turntable.rotation.y = 0; show(); }

  return {
    group,
    refresh(next) {
      settings = next;
      holder.position.y = settings.posture === 'seated' ? config.seatedOffset : 0;
      draw();
    },
    enter() { group.visible = true; reset(); },
    exit() { group.visible = false; },
    preview() { group.visible = true; time = 999; show(); },
    update(dt) {
      if (!group.visible) return;
      time += dt;
      turntable.rotation.y += dt * 0.35;
      show();
    },
  };
}
