import * as THREE from "three";

const SKIN = 0xD9A878, SHIRT = 0x3D6E8F, PANTS = 0x3A3A3E, SHOE = 0x24242A, HAIR = 0x2B2420;

type Limb = { pivot: THREE.Group; phase: number };

export type Character = {
  group: THREE.Group;
  setYaw: (yaw: number, dt: number, damp?: number) => void;
  setWalking: (moving: boolean, running: boolean, dt: number) => void;
  dispose: () => void;
};

function box(w: number, h: number, d: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.02 }));
  m.castShadow = false;
  return m;
}

function limb(w: number, h: number, d: number, color: number, yTop: number, phase: number): Limb {
  const pivot = new THREE.Group();
  pivot.position.y = yTop;
  const mesh = box(w, h, d, color);
  mesh.position.y = -h / 2;
  pivot.add(mesh);
  return { pivot, phase };
}

/** Builds a stylised low-poly human, 1.72 m tall, centred on its feet at (0,0,0) in local space. */
export function createCharacter(): Character {
  const group = new THREE.Group();

  const hipY = 0.92, shoulderY = 1.42, headR = 0.12;
  const legs = [limb(0.14, hipY, 0.16, PANTS, hipY, 0), limb(0.14, hipY, 0.16, PANTS, hipY, Math.PI)];
  const shoes = [box(0.15, 0.06, 0.24, SHOE), box(0.15, 0.06, 0.24, SHOE)];
  legs.forEach((l, i) => { shoes[i]!.position.y = -hipY + 0.03; shoes[i]!.position.z = 0.03; l.pivot.add(shoes[i]!); l.pivot.position.x = i === 0 ? -0.1 : 0.1; group.add(l.pivot); });

  const torso = box(0.38, shoulderY - hipY, 0.22, SHIRT);
  torso.position.y = hipY + (shoulderY - hipY) / 2;
  group.add(torso);

  const armLen = hipY - 0.1;
  const arms = [limb(0.1, armLen, 0.1, SHIRT, shoulderY, Math.PI), limb(0.1, armLen, 0.1, SHIRT, shoulderY, 0)];
  arms.forEach((a, i) => { a.pivot.position.x = i === 0 ? -0.23 : 0.23; group.add(a.pivot); });
  const hands = arms.map(() => box(0.1, 0.1, 0.1, SKIN));
  hands.forEach((h, i) => { h.position.y = -armLen - 0.02; arms[i]!.pivot.add(h); });

  const head = new THREE.Mesh(new THREE.SphereGeometry(headR, 10, 8), new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.8 }));
  head.position.y = shoulderY + headR + 0.03;
  group.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(headR * 1.02, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: HAIR, roughness: 0.9 }));
  hair.position.copy(head.position);
  group.add(hair);

  let walkPhase = 0, yawVel = 0;
  const setWalking = (moving: boolean, running: boolean, dt: number) => {
    const speed = running ? 9 : 5.2;
    if (moving) walkPhase += dt * speed; else walkPhase += (((-walkPhase) % (Math.PI * 2)) * Math.min(1, dt * 8));
    const amp = moving ? (running ? 0.62 : 0.42) : 0;
    for (const l of legs) l.pivot.rotation.x = Math.sin(walkPhase + l.phase) * amp;
    for (const a of arms) a.pivot.rotation.x = Math.sin(walkPhase + a.phase) * amp * 0.85;
  };

  const setYaw = (targetYaw: number, dt: number, damp = 10) => {
    let d = (targetYaw - group.rotation.y) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    const k = 1 - Math.exp(-damp * dt);
    group.rotation.y += d * k;
    yawVel = d;
  };
  void yawVel;

  const dispose = () => {
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose()); else mat?.dispose();
    });
  };

  return { group, setYaw, setWalking, dispose };
}
