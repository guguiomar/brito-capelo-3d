const LOOK_SENS = 0.0032;

function createKeyboard() {
  const down = new Set<string>();
  let toggleView = false, toggleFull = false;
  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].indexOf(k) >= 0) e.preventDefault();
    down.add(k);
    if (k === "v") toggleView = true;
    if (k === "f") toggleFull = true;
  };
  const onKeyUp = (e: KeyboardEvent) => down.delete(e.key.toLowerCase());
  const onBlur = () => down.clear();
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  return {
    read() {
      let forward = 0, strafe = 0;
      if (down.has("w") || down.has("arrowup")) forward += 1;
      if (down.has("s") || down.has("arrowdown")) forward -= 1;
      if (down.has("d") || down.has("arrowright")) strafe += 1;
      if (down.has("a") || down.has("arrowleft")) strafe -= 1;
      const run = down.has("shift");
      const v = toggleView, f = toggleFull;
      toggleView = false; toggleFull = false;
      return { forward, strafe, run, toggleView: v, toggleFull: f };
    },
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    }
  };
}

function createLook(viewport: HTMLElement) {
  let accX = 0, accY = 0;
  let dragId: number | null = null, lastX = 0, lastY = 0;
  const locked = () => document.pointerLockElement === viewport;
  const onMove = (e: PointerEvent) => {
    if (locked()) return;
    if (dragId === null || e.pointerId !== dragId) return;
    accX += e.clientX - lastX; accY += e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
  };
  const onLockedMove = (e: MouseEvent) => { if (locked()) { accX += e.movementX || 0; accY += e.movementY || 0; } };
  const onDown = (e: PointerEvent) => {
    if (dragId !== null) return;
    dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY;
    viewport.setPointerCapture(e.pointerId);
  };
  const onUp = (e: PointerEvent) => { if (dragId === e.pointerId) dragId = null; };
  viewport.addEventListener("pointerdown", onDown);
  viewport.addEventListener("pointermove", onMove);
  viewport.addEventListener("pointerup", onUp);
  viewport.addEventListener("pointercancel", onUp);
  document.addEventListener("mousemove", onLockedMove);
  return {
    read() {
      const dx = accX, dy = accY; accX = 0; accY = 0;
      return { yaw: -dx * LOOK_SENS, pitch: -dy * LOOK_SENS };
    },
    isLocked: locked,
    requestLock() { viewport.requestPointerLock?.(); },
    exitLock() { if (locked()) document.exitPointerLock(); },
    dispose() {
      viewport.removeEventListener("pointerdown", onDown);
      viewport.removeEventListener("pointermove", onMove);
      viewport.removeEventListener("pointerup", onUp);
      viewport.removeEventListener("pointercancel", onUp);
      document.removeEventListener("mousemove", onLockedMove);
    }
  };
}

export function createJoystick(container: HTMLElement) {
  const el = document.createElement("div");
  el.className = "walk-joystick";
  const stick = document.createElement("div");
  stick.className = "walk-joystick-stick";
  el.appendChild(stick);
  container.appendChild(el);
  let active = -1, cx = 0, cy = 0, x = 0, y = 0;
  const R = 44;
  const place = (dx: number, dy: number) => {
    const d = Math.hypot(dx, dy), k = d > R ? R / d : 1;
    x = dx * k; y = dy * k;
    stick.style.transform = `translate(${x}px, ${y}px)`;
  };
  const onDown = (e: PointerEvent) => {
    if (active >= 0) return;
    active = e.pointerId; const r = el.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    el.setPointerCapture(e.pointerId); place(e.clientX - cx, e.clientY - cy);
  };
  const onMove = (e: PointerEvent) => { if (e.pointerId === active) place(e.clientX - cx, e.clientY - cy); };
  const onUp = (e: PointerEvent) => { if (e.pointerId === active) { active = -1; place(0, 0); } };
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
  el.addEventListener("pointercancel", onUp);
  return {
    el,
    read() { return { x: x / R, y: y / R }; },
    dispose() {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      container.removeChild(el);
    }
  };
}

export type ControlsState = { forward: number; strafe: number; run: boolean; yaw: number; pitch: number; toggleView: boolean; toggleFull: boolean; locked: boolean };

export function createControls(viewport: HTMLElement, joystick: { read(): { x: number; y: number } } | null) {
  const kb = createKeyboard();
  const look = createLook(viewport);
  return {
    poll(): ControlsState {
      const k = kb.read();
      const j = joystick ? joystick.read() : { x: 0, y: 0 };
      const l = look.read();
      let forward = k.forward - j.y, strafe = k.strafe + j.x;
      const mag = Math.hypot(forward, strafe);
      if (mag > 1) { forward /= mag; strafe /= mag; }
      return { forward, strafe, run: k.run, yaw: l.yaw, pitch: l.pitch, toggleView: k.toggleView, toggleFull: k.toggleFull, locked: look.isLocked() };
    },
    requestLock: look.requestLock,
    exitLock: look.exitLock,
    isLocked: look.isLocked,
    dispose() { kb.dispose(); look.dispose(); }
  };
}
