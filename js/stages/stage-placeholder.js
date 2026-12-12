// Stand-in for stages 2–5 until they are built: shows the stage title and "not built yet".
import * as THREE from 'three';
import { createTextPanel, rgba } from '../core/text.js';

export function createPlaceholderStage({ config, colors, stage, number }) {
  const group = new THREE.Group();
  group.name = 'stage-' + stage.id;
  group.visible = false;

  const panel = createTextPanel({ widthM: 2.6, heightM: 0.9, px: 1800, background: rgba(colors.navy, 0.92), border: colors.gold });
  panel.position.set(0, 1.55, -3);
  group.add(panel);

  return {
    group,
    refresh(settings) {
      const lang = settings.language;
      const ui = config.ui[lang];
      panel.userData.setText([
        { text: `${ui.stage} ${number} — ${stage.title[lang]}`, size: 0.17, color: colors.gold },
        { text: config.texts.stageNotBuilt[lang], size: 0.12, color: '#ffffff', weight: 400 },
      ], lang === 'ar' ? 'rtl' : 'ltr');
    },
    enter() { group.visible = true; },
    exit() { group.visible = false; },
    preview() { group.visible = true; },
    update() {},
  };
}
