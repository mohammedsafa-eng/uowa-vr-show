// Stage 1 — Welcome: university logo and the welcome line for the delegation.
import * as THREE from 'three';
import { createTextPanel, fill, rgba, logoCard } from '../core/text.js';

const FADE_SECONDS = 1.5;
const LOGO_Y = 2.45; // metres above the floor

export function createWelcomeStage({ config, colors, onLogoMissing }) {
  const group = new THREE.Group();
  group.name = 'stage-welcome';
  group.visible = false;

  const front = new THREE.Group();
  front.position.set(0, 0, -3);
  group.add(front);

  // --- logo (or a text placeholder when assets/logo.png is missing) ---
  const logoHolder = new THREE.Group();
  logoHolder.position.set(0, LOGO_Y, 0);
  front.add(logoHolder);

  let placeholder = null;
  new THREE.TextureLoader().load(
    config.university.logo,
    (tex) => {
      // The logo is navy and gold, so it sits on a white card (it would vanish on the navy wall).
      const card = logoCard(tex.image, colors.gold);
      tex.dispose();
      const h = 1.1;
      const logo = new THREE.Mesh(
        new THREE.PlaneGeometry(h * card.width / card.height, h),
        new THREE.MeshBasicMaterial({ map: card.texture, transparent: true })
      );
      logoHolder.add(logo);
      halo.visible = false; // the halo is only for the text placeholder
    },
    undefined,
    () => {
      placeholder = createTextPanel({ widthM: 1.9, heightM: 0.6, px: 1600, background: rgba(colors.navy, 0.92), border: colors.gold });
      logoHolder.add(placeholder);
      draw();
      if (onLogoMissing) onLogoMissing();
    }
  );

  // gold halo behind the logo
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.6, 0.02, 6, 64),
    new THREE.MeshBasicMaterial({ color: colors.gold, transparent: true })
  );
  halo.position.set(0, LOGO_Y, -0.05);
  front.add(halo);

  // --- welcome text ---
  const welcome = createTextPanel({ widthM: 3.2, heightM: 1.1, px: 2048, background: rgba(colors.navy, 0.96), border: colors.gold });
  welcome.position.set(0, 1.25, 0);
  front.add(welcome);

  let settings = { delegationName: '', language: 'ar' };
  let time = 0;

  function draw() {
    const lang = settings.language;
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    const values = { delegationName: settings.delegationName };
    const message = (config.texts.welcomeMessage || {})[lang];
    welcome.userData.setText([
      { text: fill(config.texts.welcome[lang], values), size: 0.15, color: colors.gold },
      message ? { text: fill(message, values), size: 0.085, color: '#ffffff', weight: 400, gap: 0.05 } : null,
    ], dir);
    if (placeholder) {
      placeholder.userData.setText([{ text: config.university.name[lang], size: lang === 'ar' ? 0.26 : 0.2, color: '#ffffff' }], dir);
    }
  }

  function setOpacity(a) {
    front.traverse((o) => { if (o.material) o.material.opacity = a; });
  }

  return {
    group,
    refresh(next) { settings = next; draw(); },
    enter() { group.visible = true; time = 0; setOpacity(0); },
    exit() { group.visible = false; },
    // Preview: shown fully, without animation, before the show starts.
    preview() { group.visible = true; time = FADE_SECONDS; setOpacity(1); },
    update(dt) {
      if (!group.visible) return;
      time += dt;
      const a = Math.min(time / FADE_SECONDS, 1);
      setOpacity(a);
      logoHolder.position.y = LOGO_Y + Math.sin(time * 0.8) * 0.03;
      halo.rotation.z += dt * 0.3;
      halo.scale.setScalar(1 + Math.sin(time * 1.2) * 0.03);
    },
  };
}
