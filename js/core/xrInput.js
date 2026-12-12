// Controller buttons for the operator inside the headset (Quest Touch controllers):
// right controller A = next, B = previous; hold A or B for LONG_PRESS_MS = restart.
// The controller vibrates briefly to confirm a press, and longer to confirm a restart.
const LONG_PRESS_MS = 2000;
const BUTTON_A = 4; // xr-standard gamepad mapping on Quest: buttons[4] = A, buttons[5] = B
const BUTTON_B = 5;

export function createXRButtons(renderer, { onNext, onPrevious, onRestart }) {
  const held = { [BUTTON_A]: null, [BUTTON_B]: null }; // { since, fired }

  return function poll() {
    const session = renderer.xr.getSession();
    if (!session) { held[BUTTON_A] = held[BUTTON_B] = null; return; }
    let gp = null;
    for (const src of session.inputSources) {
      if (src.handedness === 'right' && src.gamepad) gp = src.gamepad;
    }
    const buzz = (strength, ms) => {
      const h = gp && gp.hapticActuators && gp.hapticActuators[0];
      if (h && h.pulse) Promise.resolve(h.pulse(strength, ms)).catch(() => {});
    };
    const now = performance.now();
    for (const b of [BUTTON_A, BUTTON_B]) {
      const pressed = !!(gp && gp.buttons[b] && gp.buttons[b].pressed);
      const h = held[b];
      if (pressed && !h) {
        held[b] = { since: now, fired: false };
      } else if (pressed && h && !h.fired && now - h.since >= LONG_PRESS_MS) {
        h.fired = true;
        buzz(1.0, 300);
        onRestart();
      } else if (!pressed && h) {
        if (!h.fired) { buzz(0.6, 60); (b === BUTTON_A ? onNext : onPrevious)(); }
        held[b] = null;
      }
    }
  };
}
