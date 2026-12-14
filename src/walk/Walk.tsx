import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ATUAL, NOVO, f1 } from "../App";
import type { Room } from "../App";
import { Segmented, Button, Section, Text } from "../ui";
import { buildApartment, roomAtPoint, resolveMove, teleportPoint, wallColliders, PLAYER_R, WALL_H } from "./geom";
import type { ApartmentGeom } from "./geom";
import { buildApartmentScene } from "./scene";
import type { CustomArt, SceneBundle } from "./scene";
import { createCharacter } from "./character";
import type { Character } from "./character";
import { createControls, createJoystick } from "./controls";
import { drawMinimap, canvasToWorld } from "./minimap";
import type { Apt, DesignState } from "../redesign/types";
import { defaultDesign } from "../redesign/types";
import { copyCurrentUrl, decodeDesign, encodeDesign } from "../redesign/state";
import { sampleCanvasColors } from "../redesign/art";
import RedesignPanel from "../redesign/Panel";

type Person = "pov" | "third";
const isLowEnd = typeof window !== "undefined" && typeof matchMedia === "function" &&
  (matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency ?? 8) <= 4);
const WALK_SPEED = 1.8, RUN_SPEED = 3.6, EYE_H = 1.65;
// third-person framing: camera backs up to THIRD_BACK behind the character (horizontally) and sits
// THIRD_UP above the look-at point. When a wall cuts the back-off short (e.g. a shallow hall) the
// camera rises toward THIRD_UP + THIRD_UP_BOOST instead, trading distance for height — headroom is
// almost always available indoors even when floor space isn't, which keeps the character from
// filling the frame in cramped rooms.
const THIRD_BACK = 2.4, THIRD_UP = 0.9, THIRD_UP_BOOST = 1.1, THIRD_LOOKAT_H = 1.4, THIRD_HEAD_H = 1.6;
const CAM_MIN_DIST = 0.6, CAM_WALL_MARGIN = 0.2, CAM_FADE_DIST = 1.3, CAM_FADE_OPACITY = 0.25;

function readUrl(): { apt: Apt; design: DesignState } {
  const sp = new URLSearchParams(window.location.search);
  const apt: Apt = sp.get("apt") === "novo" ? "novo" : "atual";
  return { apt, design: decodeDesign(sp.get("d"), apt) };
}
function writeUrl(apt: Apt, design: DesignState) {
  const sp = new URLSearchParams(window.location.search);
  sp.set("mode", "pov"); sp.set("apt", apt); sp.set("d", encodeDesign(design));
  history.replaceState(null, "", "?" + sp.toString());
}

type Sim = { x: number; z: number; yaw: number; pitch: number; camDist: number; bob: number; roomId: string | null };

export default function Walk() {
  const init = useMemo(readUrl, []);
  const [apt, setApt] = useState<Apt>(init.apt);
  const [person, setPerson] = useState<Person>("pov");
  const [furn, setFurn] = useState<"com" | "sem">("com");
  const [locked, setLocked] = useState(false);
  const [full, setFull] = useState(false);
  const [room, setRoom] = useState<{ name: string; area: number } | null>(null);
  const [designAtual, setDesignAtual] = useState<DesignState>(() => (init.apt === "atual" ? init.design : defaultDesign("atual")));
  const [designNovo, setDesignNovo] = useState<DesignState>(() => (init.apt === "novo" ? init.design : defaultDesign("novo")));
  const [customArtAtual, setCustomArtAtual] = useState<CustomArt | null>(null);
  const [customArtNovo, setCustomArtNovo] = useState<CustomArt | null>(null);
  const design = apt === "atual" ? designAtual : designNovo;
  const setDesign = apt === "atual" ? setDesignAtual : setDesignNovo;
  const customArt = apt === "atual" ? customArtAtual : customArtNovo;
  const setCustomArt = apt === "atual" ? setCustomArtAtual : setCustomArtNovo;

  const wrapRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const joystickHostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<ReturnType<typeof createControls> | null>(null);
  const characterRef = useRef<Character | null>(null);
  const bundleRef = useRef<SceneBundle | null>(null);
  const geomRef = useRef<ApartmentGeom | null>(null);
  const collidersRef = useRef<ReturnType<typeof wallColliders>>([]);
  const simRef = useRef<Sim>({ x: 0, z: 0, yaw: 0, pitch: 0, camDist: THIRD_BACK, bob: 0, roomId: null });
  const raycasterRef = useRef(new THREE.Raycaster());
  const fadedWallsRef = useRef<Set<THREE.Mesh>>(new Set());
  const aptRef = useRef(apt), personRef = useRef(person), furnRef = useRef(furn);
  useEffect(() => { aptRef.current = apt; }, [apt]);
  useEffect(() => { personRef.current = person; }, [person]);
  useEffect(() => { furnRef.current = furn; bundleRef.current && (bundleRef.current.furnitureGroup.visible = furn === "com"); }, [furn]);

  // mount: renderer, camera, controls, character, loop, resize, pointer-lock listener
  useEffect(() => {
    const viewport = viewportRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    viewport.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = "none";
    rendererRef.current = renderer;
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 100);
    camera.rotation.order = "YXZ";
    cameraRef.current = camera;
    const joystick = createJoystick(joystickHostRef.current!);
    const controls = createControls(viewport, joystick);
    controlsRef.current = controls;
    const character = createCharacter();
    characterRef.current = character;

    const resize = () => {
      const w = Math.max(240, viewport.clientWidth), h = Math.max(200, viewport.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(viewport);

    const onLockChange = () => setLocked(document.pointerLockElement === viewport);
    document.addEventListener("pointerlockchange", onLockChange);

    let raf = 0, last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const geom = geomRef.current; if (!geom) return;
      const ctl = controls.poll();
      if (ctl.toggleView) setPerson((p) => (p === "pov" ? "third" : "pov"));
      const sim = simRef.current;
      sim.yaw += ctl.yaw; sim.pitch = Math.max(-1.3, Math.min(1.3, sim.pitch + ctl.pitch));

      const fx = -Math.sin(sim.yaw), fz = -Math.cos(sim.yaw), rx = Math.cos(sim.yaw), rz = -Math.sin(sim.yaw);
      let mx = fx * ctl.forward + rx * ctl.strafe, mz = fz * ctl.forward + rz * ctl.strafe;
      const mmag = Math.hypot(mx, mz);
      const moving = mmag > 0.02;
      if (moving) { mx /= mmag; mz /= mmag; }
      const speed = ctl.run ? RUN_SPEED : WALK_SPEED;
      const colliders = furnRef.current === "com" ? collidersRef.current.concat(geom.furniture) : collidersRef.current;
      const next = resolveMove(sim.x + mx * speed * dt * (moving ? 1 : 0), sim.z + mz * speed * dt * (moving ? 1 : 0), colliders, PLAYER_R);
      sim.x = next.x; sim.z = next.z;

      sim.bob = moving ? sim.bob + dt * speed * 4.2 : sim.bob * 0.9;
      character.group.position.set(sim.x, 0, sim.z);
      character.setWalking(moving, ctl.run, dt);
      if (moving) character.setYaw(Math.atan2(-mx, -mz), dt);
      character.group.visible = personRef.current === "third";
      if (bundleRef.current) bundleRef.current.ceilingsGroup.visible = personRef.current === "pov";

      if (personRef.current === "pov") {
        if (fadedWallsRef.current.size) {
          for (const m of fadedWallsRef.current) { const mat = m.material as THREE.MeshStandardMaterial; mat.transparent = false; mat.opacity = 1; }
          fadedWallsRef.current.clear();
        }
        camera.position.set(sim.x, EYE_H + Math.sin(sim.bob) * 0.02, sim.z);
        camera.rotation.set(sim.pitch, sim.yaw, 0, "YXZ");
      } else {
        // horizontal back-off direction follows yaw only; pitch instead steers the look-at height,
        // so looking up/down never shrinks the collision back-off distance
        const backX = Math.sin(sim.yaw), backZ = Math.cos(sim.yaw);
        const origin = new THREE.Vector3(sim.x, THIRD_HEAD_H, sim.z);
        const bundle = bundleRef.current;
        const candidates: THREE.Object3D[] = bundle ? bundle.wallsGroup.children.concat(furnRef.current === "com" ? bundle.furnitureGroup.children : []) : [];
        const raycaster = raycasterRef.current;
        raycaster.set(origin, new THREE.Vector3(backX, 0, backZ));
        raycaster.near = 0.01; raycaster.far = THIRD_BACK;
        const hits = candidates.length ? raycaster.intersectObjects(candidates, false) : [];
        const nearestDist = hits.length ? hits[0]!.distance : THIRD_BACK;
        const targetDist = Math.max(CAM_MIN_DIST, Math.min(THIRD_BACK, nearestDist - CAM_WALL_MARGIN));
        sim.camDist += (targetDist - sim.camDist) * Math.min(1, dt * 8);
        const finalDist = sim.camDist;
        // the less room there is to back off, the higher the camera rises to compensate
        const openness = Math.max(0, Math.min(1, finalDist / THIRD_BACK));
        const height = THIRD_LOOKAT_H + THIRD_UP + (1 - openness) * THIRD_UP_BOOST;

        const bb = geom.bbox;
        const camX = Math.min(bb[2] - 0.15, Math.max(bb[0] + 0.15, origin.x + backX * finalDist));
        const camZ = Math.min(bb[3] - 0.15, Math.max(bb[1] + 0.15, origin.z + backZ * finalDist));
        const camY = Math.max(0.3, Math.min(WALL_H - 0.1, height));
        camera.position.set(camX, camY, camZ);
        const lookAtY = Math.max(0.3, Math.min(WALL_H - 0.2, THIRD_LOOKAT_H + sim.pitch * 1.2));
        camera.lookAt(sim.x, lookAtY, sim.z);

        const newFaded = new Set<THREE.Mesh>();
        if (bundle && finalDist < CAM_FADE_DIST && hits.length) {
          for (const h of hits) {
            if (h.distance > nearestDist + 0.05) break;
            const obj = h.object as THREE.Mesh;
            if (obj.parent === bundle.wallsGroup) newFaded.add(obj);
          }
        }
        for (const m of fadedWallsRef.current) {
          if (!newFaded.has(m)) { const mat = m.material as THREE.MeshStandardMaterial; mat.transparent = false; mat.opacity = 1; }
        }
        for (const m of newFaded) { const mat = m.material as THREE.MeshStandardMaterial; mat.transparent = true; mat.opacity = CAM_FADE_OPACITY; }
        fadedWallsRef.current = newFaded;
      }

      const r = roomAtPoint(geom.rooms, sim.x, sim.z);
      const rid = r ? r.id : null;
      if (rid !== sim.roomId) { sim.roomId = rid; setRoom(r ? { name: r.name, area: r.area } : null); }

      renderer.render(bundleRef.current ? bundleRef.current.scene : new THREE.Scene(), camera);
      const mc = mapRef.current;
      if (mc) { const ctx = mc.getContext("2d"); if (ctx) drawMinimap(ctx, mc.width, mc.height, geom, sim.x, sim.z, sim.yaw, false, sim.roomId); }

      (window as any).__walk = { apt: aptRef.current, person: personRef.current, furn: furnRef.current, x: sim.x, z: sim.z, roomId: sim.roomId, roomName: r ? r.name : null, locked: document.pointerLockElement === viewport };
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("pointerlockchange", onLockChange);
      controls.dispose();
      joystick.dispose();
      character.dispose();
      if (bundleRef.current) bundleRef.current.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement) renderer.domElement.parentElement.removeChild(renderer.domElement);
    };
  }, []);

  // rebuild geometry when the chosen flat changes; rebuild visuals whenever the flat or the
  // redesign (walls/floor/furniture/art/lighting) changes, without resetting the player's position
  const prevAptRef = useRef<Apt | null>(null);
  useEffect(() => {
    writeUrl(apt, design);
    const aptChanged = prevAptRef.current !== apt;
    prevAptRef.current = apt;
    let geom = geomRef.current;
    if (aptChanged || !geom) {
      const rooms: Room[] = apt === "atual" ? ATUAL : NOVO;
      geom = buildApartment(rooms);
      geomRef.current = geom;
      collidersRef.current = wallColliders(geom);
    }
    if (bundleRef.current) bundleRef.current.dispose();
    fadedWallsRef.current.clear();
    const bundle = buildApartmentScene(geom, design, customArt, isLowEnd);
    bundle.furnitureGroup.visible = furnRef.current === "com";
    if (characterRef.current) bundle.scene.add(characterRef.current.group);
    bundleRef.current = bundle;
    if (rendererRef.current) rendererRef.current.shadowMap.enabled = bundle.shadowsEnabled;
    if (aptChanged) {
      const sim = simRef.current;
      sim.x = geom.spawn.x; sim.z = geom.spawn.z; sim.yaw = geom.spawn.yaw; sim.pitch = -0.05; sim.camDist = THIRD_BACK; sim.bob = 0;
      const r = roomAtPoint(geom.rooms, sim.x, sim.z);
      sim.roomId = r ? r.id : null;
      setRoom(r ? { name: r.name, area: r.area } : null);
    }
  }, [apt, design, customArt]);

  const rooms = apt === "atual" ? ATUAL : NOVO;
  const teleport = (id: string) => {
    const geom = geomRef.current; if (!geom) return;
    const p = teleportPoint(geom.rooms, id, furnRef.current === "com" ? geom.furniture : null);
    simRef.current.x = p.x; simRef.current.z = p.z;
  };
  const onMapPick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const geom = geomRef.current; if (!geom) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const w = canvasToWorld(e.currentTarget.width, e.currentTarget.height, geom, (e.clientX - rect.left) * (e.currentTarget.width / rect.width), (e.clientY - rect.top) * (e.currentTarget.height / rect.height));
    const colliders = furnRef.current === "com" ? collidersRef.current.concat(geom.furniture) : collidersRef.current;
    const p = resolveMove(w.x, w.z, colliders, PLAYER_R);
    simRef.current.x = p.x; simRef.current.z = p.z;
  };

  return (
    <Section heading="Visitar (POV)">
      <Text>Percorra os dois apartamentos a pé: WASD/setas para andar, Shift para correr, arrastar para olhar em torno, V para alternar 1.ª/3.ª pessoa.</Text>
      <div className="walk-hud-row">
        <Segmented<Apt> options={[{ value: "atual", label: "Atual (Av. Menéres · T2)" }, { value: "novo", label: "Novo (Brito Capelo 1023 · 3L-T4)" }]} value={apt} onChange={setApt} />
        <Segmented<Person> options={[{ value: "pov", label: "1.ª Pessoa (POV)" }, { value: "third", label: "3.ª Pessoa (Personagem)" }]} value={person} onChange={setPerson} />
        <Segmented<"com" | "sem"> options={[{ value: "com", label: "Com mobília" }, { value: "sem", label: "Sem mobília" }]} value={furn} onChange={setFurn} />
      </div>
      <div className="walk-hud-row">
        <Button label={locked ? "Rato bloqueado (Esc liberta)" : "Bloquear rato"} variant={locked ? "primary" : "quiet"} onClick={() => (locked ? controlsRef.current?.exitLock() : controlsRef.current?.requestLock())} />
        <Button label={full ? "Sair de ecrã inteiro" : "Ecrã inteiro"} variant={full ? "primary" : "quiet"} onClick={() => setFull((f) => !f)} />
      </div>
      <div className="walk-roomline">{room ? room.name + " · " + f1(room.area) + " m²" : "—"}</div>
      <div ref={wrapRef} className={"walk-viewport" + (full ? " is-full" : "")}>
        <div ref={viewportRef} className="walk-canvas-host" />
        <div ref={joystickHostRef} className="walk-joystick-host" />
        <canvas ref={mapRef} className="walk-minimap" width={150} height={150} onPointerDown={onMapPick} />
        {full ? <button type="button" className="walk-exit-full" onClick={() => setFull(false)}>Fechar ecrã inteiro</button> : null}
      </div>
      <RedesignPanel
        design={design}
        onChange={setDesign}
        rooms={rooms.map((r: Room) => ({ id: r.id, name: r.name }))}
        onCopyLink={copyCurrentUrl}
        onReset={() => { setDesign(defaultDesign(apt)); setCustomArt(null); }}
        onCustomArt={(cv) => setCustomArt(cv ? { canvas: cv, ...sampleCanvasColors(cv) } : null)}
        hasCustomArt={!!customArt}
      />
      <div className="walk-pills">
        <span className="walk-pills-label">Ir para:</span>
        {rooms.map((r) => <Button key={r.id} label={r.name} variant={room?.name === r.name ? "primary" : "quiet"} onClick={() => teleport(r.id)} />)}
      </div>
    </Section>
  );
}
