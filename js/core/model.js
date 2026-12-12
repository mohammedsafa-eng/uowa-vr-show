// Loads the anatomy model once (config.model.file) and gives each stage its own copy.
// Model contract (see FILES.md): the file is `export default "<base64 GLB>"`, and every top-level
// node in the GLB is named "<layer>__<part>", e.g. skin__body, bones__skull, organs__heart.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

let loading = null;

// Resolves to { layers: { skin: [nodes], bones: [nodes], ... } }. These nodes are the shared
// originals: never add them to the scene, use buildBody() or cloneNode() for a copy.
export function loadAnatomyModel(config) {
  if (!loading) {
    const url = new URL(config.model.file, document.baseURI).href;
    loading = import(url)
      .then((m) => {
        if (typeof m.default !== 'string') throw new Error('model file has no base64 text in "export default"');
        const text = atob(m.default);
        const bytes = new Uint8Array(text.length);
        for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
        return new Promise((resolve, reject) => new GLTFLoader().parse(bytes.buffer, '', resolve, reject));
      })
      .then((gltf) => {
        const layers = {};
        for (const node of gltf.scene.children) {
          const layer = node.name.split('__')[0];
          (layers[layer] = layers[layer] || []).push(node);
        }
        return { layers };
      });
  }
  return loading;
}

// A copy of one node with its own materials. With fadeable, materials are made "transparent" from the
// start (at full opacity) so a stage can fade them later without the shader being rebuilt mid-show.
// Without it they keep the model's own setting (cheaper to draw).
export function cloneNode(node, fadeable = false) {
  const copy = node.clone();
  copy.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    if (fadeable) for (const m of [].concat(o.material)) m.transparent = true;
  });
  return copy;
}

// A life-size copy of the body: feet on the floor (y = 0), centred on x = z = 0, `height` metres tall.
// order: layer ids to include, outer to inner; missing layers are skipped.
// fadeable: true for a stage that fades layers (see cloneNode). The skin never hides inner layers by depth.
// Resolves to { root, groups: { id: Group }, order: [ids found], modelToRoot(Vector3) }.
export function buildBody(config, { order, height, fadeable = false }) {
  return loadAnatomyModel(config).then(({ layers }) => {
    const root = new THREE.Group();
    const inner = new THREE.Group();
    root.add(inner);
    const groups = {};
    const found = [];
    for (const id of order) {
      if (!layers[id]) continue;
      const g = new THREE.Group();
      g.name = id;
      layers[id].forEach((node) => g.add(cloneNode(node, fadeable)));
      if (id === 'skin') { // as in explore.html: drawn last and without depth, so organs show through it
        g.traverse((o) => { if (o.isMesh) { o.renderOrder = 5; for (const m of [].concat(o.material)) m.depthWrite = false; } });
      }
      inner.add(g);
      groups[id] = g;
      found.push(id);
    }
    if (!found.length) throw new Error('none of these layers are in the model: ' + order.join(', '));
    const box = new THREE.Box3().setFromObject(inner);
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const s = height / size.y;
    inner.scale.setScalar(s);
    inner.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    // a point given in the model's own coordinates (e.g. explore.html label points) -> root coordinates
    const modelToRoot = (v) => v.clone().multiplyScalar(s).add(inner.position);
    return { root, groups, order: found, modelToRoot };
  });
}

// Every material under an object, for fading.
export function materialsOf(object) {
  const mats = [];
  object.traverse((o) => { if (o.isMesh) mats.push(...[].concat(o.material)); });
  return mats;
}
