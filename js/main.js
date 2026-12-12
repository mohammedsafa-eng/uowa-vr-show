// Entry point: loads config.json, builds the operator screen, the hall and the stages.
import { createWorld, countTriangles, EYE_HEIGHT } from './core/world.js';
import { Sequencer } from './core/sequencer.js';
import { createXRButtons } from './core/xrInput.js';
import { createWelcomeStage } from './stages/stage1-welcome.js';
import { createBodyStage } from './stages/stage2-body.js';
import { createHeartStage } from './stages/stage3-heart.js';
import { createDrugStage } from './stages/stage4-drug.js';
import { createClosingStage } from './stages/stage5-closing.js';
import { createPlaceholderStage } from './stages/stage-placeholder.js';
import { loadAnatomyModel } from './core/model.js';

// Stage id (from config.json "stages") -> the file that builds it.
// To add a stage: create js/stages/stageN-name.js, import it above, add one line here.
// Any id not listed shows the "not built yet" placeholder, so the show never breaks.
const STAGE_BUILDERS = {
  welcome: createWelcomeStage,
  body: createBodyStage,
  heart: createHeartStage,
  drug: createDrugStage,
  closing: createClosingStage,
};

const STORAGE_KEY = 'uowaVrShow.settings';
const $ = (id) => document.getElementById(id);

async function loadConfig() {
  const res = await fetch('config.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('config.json could not be loaded (' + res.status + ')');
  return res.json();
}

function loadSettings(config) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { /* ignore */ }
  return {
    delegationName: typeof saved.delegationName === 'string' ? saved.delegationName : config.delegationName,
    language: saved.language === 'ar' || saved.language === 'en' ? saved.language : config.language,
    posture: saved.posture === 'standing' || saved.posture === 'seated' ? saved.posture : config.posture,
  };
}

function saveSettings(s) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* private mode: ignore */ }
}

// Wait for the bundled Cairo font so the 3D text panels are drawn with it (max 3 s).
function loadFonts() {
  if (!document.fonts) return Promise.resolve();
  const loads = ['400', '700'].flatMap((w) => [
    document.fonts.load(`${w} 64px Cairo`, 'أهلاً'),
    document.fonts.load(`${w} 64px Cairo`, 'Welcome'),
  ]);
  return Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
}

async function main() {
  const [config] = await Promise.all([loadConfig(), loadFonts()]);
  const colors = config.university.colors;
  document.documentElement.style.setProperty('--navy', colors.navy);
  document.documentElement.style.setProperty('--gold', colors.gold);

  let settings = loadSettings(config);
  const warnings = new Set(); // ui keys of problems the operator must know about (logoMissing, modelMissing)

  const world = createWorld($('viewport'), colors);

  // Stage list comes from config.json, in order.
  const stages = config.stages.map((stage, i) => {
    const build = STAGE_BUILDERS[stage.id];
    if (build) {
      return build({
        config, colors, stage, number: i + 1, world,
        onLogoMissing: () => { warnings.add('logoMissing'); showWarnings(); },
      });
    }
    return createPlaceholderStage({ config, colors, stage, number: i + 1 });
  });
  for (const s of stages) world.scene.add(s.group);

  const seq = new Sequencer(stages, config.stages.map((s) => s.duration), () => { updateStatus(); logTriangles(); }, world.fader);

  // ---------- operator screen ----------
  const nameInput = $('delegationName');
  const langSelect = $('language');
  const postureSelect = $('posture');
  function fillFields() {
    nameInput.value = settings.delegationName;
    langSelect.value = settings.language;
    postureSelect.value = settings.posture;
  }
  fillFields();

  function applySettings() {
    const lang = settings.language;
    const ui = config.ui[lang];
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-ui]').forEach((el) => { el.textContent = ui[el.dataset.ui] ?? ''; });
    $('disclaimer').replaceChildren();
    for (const l of ['ar', 'en']) {
      const span = document.createElement('span');
      span.lang = l;
      span.dir = l === 'ar' ? 'rtl' : 'ltr';
      span.textContent = config.texts.disclaimer[l];
      $('disclaimer').appendChild(span);
    }
    $('attribution').textContent = config.texts.attribution;
    showWarnings();
    translateVRButton();
    // An empty name field falls back to the default name from config.json.
    const shown = { ...settings, delegationName: settings.delegationName || config.delegationName };
    // Seated guest: lower all show content (not the hall floor) by seatedOffset metres.
    const offset = settings.posture === 'seated' ? config.seatedOffset : 0;
    for (const s of stages) s.group.position.y = -offset;
    for (const s of stages) s.refresh(shown);
    for (const s of stages) if (s.placed) s.placed();
    world.setEyeHeight(EYE_HEIGHT - offset);
    updateStatus();
  }

  function onFieldChange() {
    settings = { delegationName: nameInput.value.trim(), language: langSelect.value, posture: postureSelect.value };
    saveSettings(settings);
    applySettings();
  }
  // typing redraws every panel: wait until the operator pauses (a quarter of a second)
  let typing = null;
  nameInput.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(onFieldChange, 250); });
  langSelect.addEventListener('change', onFieldChange);
  postureSelect.addEventListener('change', onFieldChange);

  // Forget what was typed and go back to the values in config.json.
  $('btnDefaults').addEventListener('click', () => {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    settings = loadSettings(config);
    fillFields();
    applySettings();
  });

  function showWarnings() {
    const ui = config.ui[settings.language];
    showMessage([...warnings].map((k) => ui[k]).filter(Boolean).join(' — '));
  }

  // three.js writes the VR button in English; show it in the operator's language from config.json
  const VR_TEXTS = { 'ENTER VR': 'vrEnter', 'EXIT VR': 'vrExit', 'VR NOT SUPPORTED': 'vrNotSupported', 'WEBXR NEEDS HTTPS': 'vrNeedsHttps', 'WEBXR NOT AVAILABLE': 'vrNotAvailable' };
  function translateVRButton() {
    const el = world.vrElement;
    if (!el) return;
    const key = VR_TEXTS[el.textContent.trim()];
    if (key) el.dataset.vrKey = key;
    const text = el.dataset.vrKey && config.ui[settings.language][el.dataset.vrKey];
    if (text && el.textContent !== text) el.textContent = text;
  }
  if (world.vrElement) new MutationObserver(translateVRButton).observe(world.vrElement, { childList: true, characterData: true, subtree: true });

  function showMessage(text) {
    const m = $('message');
    m.textContent = text;
    m.hidden = !text;
  }

  function setPanel(mode) {
    $('operator').className = mode; // "menu" or "compact"
  }

  function updateStatus() {
    const ui = config.ui[settings.language];
    const st = config.stages[seq.index];
    if (seq.state === 'idle') { $('status').textContent = ''; return; }
    const head = `${ui.stage} ${seq.index + 1} ${ui.of} ${config.stages.length} — ${st.title[settings.language]}`;
    $('status').textContent = seq.state === 'finished'
      ? `${head} · ${ui.finished}`
      : `${head} · ${Math.ceil(seq.remaining)} ${ui.remaining}`;
  }

  function logTriangles() {
    console.info(`[show] stage ${seq.index + 1} (${seq.state}) — visible triangles: ${countTriangles(world.scene)}`);
  }

  // Any show button closes the big menu so the guest view is not covered.
  const showAction = (fn) => () => { fn(); setPanel('compact'); $('btnMenu').focus(); };
  // Start: on a headset this enters VR straight away, and the show clock starts once the guest
  // is inside VR (see "sessionstart" below). On a computer without VR it starts at once.
  let canEnterVR = false;
  world.xrSupported.then((ok) => { canEnterVR = ok; });
  $('btnStart').addEventListener('click', showAction(() => {
    const vrButton = $('VRButton');
    if (canEnterVR && vrButton && !world.renderer.xr.isPresenting) vrButton.click();
    else seq.start();
  }));
  world.renderer.xr.addEventListener('sessionstart', () => {
    // Entering VR (with Start or the Enter VR button) begins the show from the welcome,
    // unless the operator has already moved on to a later stage.
    if (seq.state !== 'running' || seq.index === 0) seq.start();
  });
  $('btnRestart').addEventListener('click', showAction(() => seq.restart()));
  $('btnNext').addEventListener('click', showAction(() => seq.next()));
  $('btnPrev').addEventListener('click', showAction(() => seq.previous()));
  $('btnMenu').addEventListener('click', () => setPanel('menu'));
  $('btnExplore').addEventListener('click', async () => {
    let res = null;
    try { res = await fetch('explore.html', { cache: 'no-cache' }); } catch { /* offline */ }
    if (!res && window.caches) res = await caches.match('explore.html').catch(() => null);
    if (res && res.ok) { location.href = 'explore.html'; return; }
    showMessage(config.ui[settings.language].exploreMissing);
  });

  // ---------- headset controller buttons ----------
  const pollButtons = createXRButtons(world.renderer, {
    onNext: () => seq.next(),
    onPrevious: () => seq.previous(),
    onRestart: () => seq.restart(),
  });

  let lastShown = -1;
  world.onUpdate((dt) => {
    pollButtons();
    seq.update(dt);
    const secs = Math.ceil(seq.remaining);
    if (secs !== lastShown) { lastShown = secs; updateStatus(); }
  });

  applySettings();
  logTriangles();

  // The anatomy model: tell the operator on the start screen if it is missing. Then prepare every
  // stage's shaders and text pictures now, while the start screen shows, so nothing stutters later.
  const warmUp = () => {
    const shown = stages.map((s) => s.group.visible);
    stages.forEach((s) => { s.group.visible = true; });
    world.renderer.compile(world.scene, world.camera);
    world.scene.traverse((o) => { if (o.userData.texture) world.renderer.initTexture(o.userData.texture); });
    stages.forEach((s, i) => { s.group.visible = shown[i]; });
  };
  loadAnatomyModel(config)
    .catch(() => { warnings.add('modelMissing'); showWarnings(); })
    .then(() => setTimeout(warmUp, 500)); // after the stages have placed their copies of the body
}

// Offline support: cache files after the first visit (only on HTTPS or localhost).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker not registered:', e));
}

main().catch((err) => {
  console.error(err);
  const s = document.getElementById('status');
  if (s) s.textContent = String(err.message || err);
});
