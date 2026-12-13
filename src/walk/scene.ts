import * as THREE from "three";
import type { ApartmentGeom } from "./geom";
import { WALL_H, WALL_T, DOOR_H } from "./geom";

/** Warm 3D floor finishes by room type — distinct from the 2D floor-plan palette in App.tsx (TYPE_COL). */
const FLOOR_COL: Record<string, number> = {
  sala: 0xC9A06C, quarto: 0xCBA474, cozinha: 0xE8E2D4, is: 0xDFE7E6, circ: 0xD6C6A0, ext: 0xCFC7AC
};

export type SceneBundle = {
  scene: THREE.Scene;
  floorsGroup: THREE.Group;
  ceilingsGroup: THREE.Group;
  furnitureGroup: THREE.Group;
  wallsGroup: THREE.Group;
  dispose(): void;
};

function disposeObject(o: THREE.Object3D) {
  o.traverse((n) => {
    const mesh = n as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose()); else mat?.dispose();
  });
}

export function buildApartmentScene(geom: ApartmentGeom): SceneBundle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xBFE0F5);

  const hemi = new THREE.HemisphereLight(0xfff6e4, 0x6b5f4e, 1.5);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xfff2da, 1.4);
  dir.position.set(7, 11, 5);
  scene.add(dir);
  scene.add(new THREE.AmbientLight(0xfff8ef, 0.55));

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xEFE9DF, roughness: 0.9, metalness: 0.02 });
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0xD8D0BE, roughness: 0.82 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.5 });
  const wallsGroup = new THREE.Group(); wallsGroup.name = "walls";
  for (const b of geom.wallBoxes) {
    const w = b.x1 - b.x0, h = b.y1 - b.y0, d = b.z1 - b.z0;
    const mat = (b.y1 <= 1.01 && b.y0 === 0 ? parapetMat : wallMat).clone();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
    wallsGroup.add(mesh);
  }
  const trim = 0.05, ft = WALL_T + 0.03;
  for (const dw of geom.doorways) {
    const vert = dw.side === "W" || dw.side === "E";
    if (!vert) {
      const left = new THREE.Mesh(new THREE.BoxGeometry(trim, DOOR_H, ft), frameMat.clone());
      left.position.set(dw.lo, DOOR_H / 2, dw.coord);
      const right = new THREE.Mesh(new THREE.BoxGeometry(trim, DOOR_H, ft), frameMat.clone());
      right.position.set(dw.hi, DOOR_H / 2, dw.coord);
      const top = new THREE.Mesh(new THREE.BoxGeometry(dw.hi - dw.lo, trim, ft), frameMat.clone());
      top.position.set((dw.lo + dw.hi) / 2, DOOR_H, dw.coord);
      wallsGroup.add(left, right, top);
    } else {
      const left = new THREE.Mesh(new THREE.BoxGeometry(ft, DOOR_H, trim), frameMat.clone());
      left.position.set(dw.coord, DOOR_H / 2, dw.lo);
      const right = new THREE.Mesh(new THREE.BoxGeometry(ft, DOOR_H, trim), frameMat.clone());
      right.position.set(dw.coord, DOOR_H / 2, dw.hi);
      const top = new THREE.Mesh(new THREE.BoxGeometry(ft, trim, dw.hi - dw.lo), frameMat.clone());
      top.position.set(dw.coord, DOOR_H, (dw.lo + dw.hi) / 2);
      wallsGroup.add(left, right, top);
    }
  }
  scene.add(wallsGroup);

  const floorsGroup = new THREE.Group(), ceilingsGroup = new THREE.Group();
  for (const room of geom.rooms) {
    const floorMat = new THREE.MeshStandardMaterial({ color: FLOOR_COL[room.type] ?? 0xD6C6A0, roughness: room.type === "is" || room.type === "cozinha" ? 0.45 : 0.85 });
    const ceilMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 1 });
    for (const r of room.rects) {
      const w = r[2] - r[0], d = r[3] - r[1];
      const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), floorMat);
      floor.position.set((r[0] + r[2]) / 2, -0.03, (r[1] + r[3]) / 2);
      floorsGroup.add(floor);
      if (room.type !== "ext") {
        const ceil = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), ceilMat);
        ceil.position.set((r[0] + r[2]) / 2, WALL_H + 0.03, (r[1] + r[3]) / 2);
        ceilingsGroup.add(ceil);
      }
    }
  }
  scene.add(floorsGroup);
  scene.add(ceilingsGroup);

  const furnitureGroup = new THREE.Group();
  for (const room of geom.rooms) for (const f of room.furn) {
    if (f.decal) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(f.w, f.d), new THREE.MeshStandardMaterial({ color: f.c, roughness: 1, transparent: true, opacity: 0.85 }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(f.x + f.w / 2, 0.005, f.z + f.d / 2);
      furnitureGroup.add(mesh);
    } else {
      const a = f.a ?? 1;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(f.w, f.h, f.d), new THREE.MeshStandardMaterial({ color: f.c, roughness: 0.85, transparent: a < 1, opacity: a }));
      mesh.position.set(f.x + f.w / 2, f.y0 + f.h / 2, f.z + f.d / 2);
      furnitureGroup.add(mesh);
    }
  }
  scene.add(furnitureGroup);

  return {
    scene, floorsGroup, ceilingsGroup, furnitureGroup, wallsGroup,
    dispose() {
      disposeObject(wallsGroup); disposeObject(floorsGroup); disposeObject(ceilingsGroup); disposeObject(furnitureGroup);
      wallMat.dispose(); parapetMat.dispose(); frameMat.dispose();
    }
  };
}
