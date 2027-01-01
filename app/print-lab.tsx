"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { ThreeMFLoader } from "three/examples/jsm/loaders/3MFLoader.js";

type MaterialKey = "PLA" | "PETG" | "ABS" | "RESIN";
const materialInfo: Record<MaterialKey, { density: number; rate: number; label: string; description: string }> = {
  PLA: { density: 1.24, rate: 2.2, label: "PLA Basic", description: "Everyday prototypes and display pieces" },
  PETG: { density: 1.27, rate: 2.8, label: "PETG", description: "Tougher, more impact-resistant parts" },
  ABS: { density: 1.04, rate: 2.6, label: "ABS", description: "Functional parts with better heat resistance" },
  RESIN: { density: 1.10, rate: 5.0, label: "Standard Resin", description: "Fine details and smooth surfaces" },
};

function estimateMeshVolume(root: THREE.Object3D): number | null {
  let total = 0;
  let found = false;
  root.updateMatrixWorld(true);
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const geometry = child.geometry as THREE.BufferGeometry;
    const position = geometry.getAttribute("position");
    if (!position) return;
    const index = geometry.index;
    const count = index ? index.count : position.count;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const matrix = child.matrixWorld;
    for (let i = 0; i < count; i += 3) {
      const ia = index ? index.getX(i) : i;
      const ib = index ? index.getX(i + 1) : i + 1;
      const ic = index ? index.getX(i + 2) : i + 2;
      a.fromBufferAttribute(position, ia).applyMatrix4(matrix);
      b.fromBufferAttribute(position, ib).applyMatrix4(matrix);
      c.fromBufferAttribute(position, ic).applyMatrix4(matrix);
      total += a.dot(new THREE.Vector3().crossVectors(b, c)) / 6;
    }
    found = true;
  });
  return found ? Math.abs(total) : null;
}

function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach((m) => m.dispose());
    }
  });
}

export default function PrintLab() {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const modelRef = useRef<THREE.Object3D | null>(null);
  const planeRef = useRef<THREE.Plane | null>(null);
  const [fileName, setFileName] = useState("No model loaded");
  const [modelStats, setModelStats] = useState<{ x: number; y: number; z: number; volume: number | null } | null>(null);
  const [material, setMaterial] = useState<MaterialKey>("PLA");
  const [infill, setInfill] = useState(15);
  const [layerHeight, setLayerHeight] = useState(0.2);
  const [wallCount, setWallCount] = useState(3);
  const [quantity, setQuantity] = useState(1);
  const [layerProgress, setLayerProgress] = useState(100);
  const [status, setStatus] = useState("Upload an OBJ, STL or 3MF file to begin.");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0b1019");
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(42, host.clientWidth / Math.max(host.clientHeight, 1), 0.01, 100000);
    camera.position.set(115, 90, 125);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.localClippingEnabled = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    scene.add(new THREE.HemisphereLight(0xc9ddff, 0x263142, 2.0));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(80, 120, 70);
    scene.add(key);
    const grid = new THREE.GridHelper(200, 20, 0x34445a, 0x1c2938);
    scene.add(grid);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 15, 0);
    const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 10000);
    planeRef.current = plane;

    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resize = () => {
      if (!host) return;
      camera.aspect = host.clientWidth / Math.max(host.clientHeight, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
    };
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
    };
  }, []);

  const applyLayer = useCallback((progress: number) => {
    if (!modelStats || !planeRef.current) return;
    const top = modelStats.y;
    const cutY = top * (progress / 100);
    // Clip away geometry above the selected horizontal plane.
    planeRef.current.constant = cutY;
    if (modelRef.current) {
      modelRef.current.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            m.clippingPlanes = [planeRef.current!];
            m.clipShadows = true;
            m.needsUpdate = true;
          });
        }
      });
    }
  }, [modelStats]);

  useEffect(() => { applyLayer(layerProgress); }, [layerProgress, applyLayer]);

  const loadFile = async (file?: File) => {
    if (!file || !sceneRef.current) return;
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!["obj", "stl", "3mf"].includes(ext || "")) {
      setStatus("That file type is not supported. Please choose OBJ, STL or 3MF.");
      return;
    }
    setBusy(true);
    setStatus("Reading model in your browser…");
    try {
      const buffer = await file.arrayBuffer();
      let object: THREE.Object3D;
      if (ext === "obj") {
        object = new OBJLoader().parse(new TextDecoder().decode(buffer));
      } else if (ext === "stl") {
        const geometry = new STLLoader().parse(buffer);
        geometry.computeVertexNormals();
        object = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: "#42a5ff", metalness: 0.12, roughness: 0.48 }));
      } else {
        object = new ThreeMFLoader().parse(buffer);
      }
      object.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.material = new THREE.MeshStandardMaterial({
            color: "#399bfa", metalness: 0.12, roughness: 0.46,
            clippingPlanes: planeRef.current ? [planeRef.current] : [],
            clipShadows: true,
          });
        }
      });
      object.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(object);
      if (box.isEmpty()) throw new Error("No printable mesh was found in this file.");
      const size = new THREE.Vector3();
      box.getSize(size);
      const center = new THREE.Vector3();
      box.getCenter(center);
      object.position.sub(center);
      // Put the model on the virtual build plate.
      object.position.y += size.y / 2;
      object.updateMatrixWorld(true);

      const volume = estimateMeshVolume(object);
      const scene = sceneRef.current!;
      if (modelRef.current) {
        scene.remove(modelRef.current);
        disposeObject(modelRef.current);
      }
      modelRef.current = object;
      scene.add(object);
      const maxDim = Math.max(size.x, size.y, size.z, 1);
      const camera = (rendererRef.current?.domElement && (rendererRef.current as any)) ? null : null;
      void camera;
      setModelStats({ x: size.x, y: size.y, z: size.z, volume });
      setFileName(file.name);
      setLayerProgress(100);
      setStatus("Model loaded. Rotate it, adjust the print settings and explore the layer cut.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not read that model.");
    } finally {
      setBusy(false);
    }
  };

  const volume = modelStats?.volume ?? null;
  const solidCm3 = volume === null ? null : volume / 1000;
  // A planning estimate only: infill plus an approximate shell fraction.
  const shellFraction = Math.min(0.55, 0.12 + wallCount * 0.035 + (layerHeight < 0.16 ? 0.025 : 0));
  const materialFraction = Math.min(1, shellFraction + (1 - shellFraction) * infill / 100);
  const grams = solidCm3 === null ? null : solidCm3 * materialInfo[material].density * materialFraction;
  const estimatedCost = grams === null ? null : Math.max(35, grams * materialInfo[material].rate + (grams * 0.9) + 25);
  const layers = modelStats ? Math.max(1, Math.ceil(modelStats.y / layerHeight)) : null;
  const printHours = grams === null ? null : Math.max(0.25, grams / (material === "RESIN" ? 12 : 8) + (layers || 0) * 0.0025);
  const fmt = (n: number, digits = 1) => n.toLocaleString(undefined, { maximumFractionDigits: digits });

  return (
    <main className="page">
      <header className="topbar">
        <a className="brand" href="#">PrintLab<span>●</span></a>
        <nav><a href="#studio">Studio</a><a href="#estimate">Instant estimate</a><a href="#how">How it works</a></nav>
        <div className="top-pill">BROWSER-BASED DEMO</div>
      </header>

      <section className="hero">
        <div className="eyebrow">3D PRINT CONFIGURATOR · EXPERIMENTAL</div>
        <h1>Bring your idea<br /><em>to life.</em></h1>
        <p>Upload a 3D model, explore a layer cut and experiment with print settings.<br className="desktop" /> Your model stays in your browser in this prototype.</p>
      </section>

      <section className="workspace" id="studio">
        <div className="viewer-card">
          <div className="card-head"><div><span className="live-dot" /> MODEL VIEWER</div><span className="file-label">{fileName}</span></div>
          <div className="viewer" ref={mountRef}>
            {!modelStats && <div className="empty-state"><div className="cube-icon">◇</div><strong>Drop your 3D model here</strong><span>OBJ · STL · 3MF</span><label className="upload-button">Choose 3D file<input type="file" accept=".obj,.stl,.3mf" onChange={(e) => loadFile(e.target.files?.[0])} /></label></div>}
            {busy && <div className="loading">Processing model…</div>}
          </div>
          <div className="viewer-foot">
            <div className="hint">Drag to rotate · Scroll to zoom · Right-click to pan</div>
            <label className="upload-button small">Replace model<input type="file" accept=".obj,.stl,.3mf" onChange={(e) => loadFile(e.target.files?.[0])} /></label>
          </div>
          <div className="layer-control">
            <div className="control-title"><span>Layer cut preview</span><strong>{layers ? `${Math.max(1, Math.round(layers * layerProgress / 100))} / ${layers} layers` : "Waiting for model"}</strong></div>
            <input aria-label="Layer preview height" type="range" min="1" max="100" value={layerProgress} onChange={(e) => setLayerProgress(Number(e.target.value))} disabled={!modelStats} />
            <div className="range-labels"><span>Build plate</span><span>Top of model</span></div>
          </div>
        </div>

        <aside className="settings-card" id="estimate">
          <div className="section-heading"><h2>Make it yours<span>.</span></h2><p>Configure your print</p></div>
          <div className="setting-block">
            <div className="label-row"><label>Material</label><span>Choose a filament</span></div>
            <div className="option-list">
              {(Object.keys(materialInfo) as MaterialKey[]).map((key) => <button key={key} className={`material-option ${material === key ? "selected" : ""}`} onClick={() => setMaterial(key)}>
                <span><b>{materialInfo[key].label}</b><small>{materialInfo[key].description}</small></span><i>{materialInfo[key].density.toFixed(2)} g/cm³</i>
              </button>)}
            </div>
          </div>
          <div className="setting-block">
            <div className="label-row"><label>Infill density</label><strong>{infill}%</strong></div>
            <input type="range" min="5" max="100" step="5" value={infill} onChange={(e) => setInfill(Number(e.target.value))} />
            <div className="range-labels"><span>Lightweight</span><span>Solid</span></div>
          </div>
          <div className="setting-block">
            <div className="label-row"><label>Layer height</label><strong>{layerHeight.toFixed(2)} mm</strong></div>
            <div className="segmented">
              {[0.12, 0.16, 0.2, 0.24, 0.28].map((v) => <button key={v} className={layerHeight === v ? "active" : ""} onClick={() => setLayerHeight(v)}>{v.toFixed(2)}</button>)}
            </div>
          </div>
          <div className="setting-block">
            <div className="label-row"><label>Wall count</label><strong>{wallCount}</strong></div>
            <input type="range" min="1" max="6" value={wallCount} onChange={(e) => setWallCount(Number(e.target.value))} />
          </div>
          <div className="setting-block">
            <div className="label-row"><label>Quantity</label><strong>{quantity} {quantity === 1 ? "piece" : "pieces"}</strong></div>
            <div className="quantity"><button onClick={() => setQuantity(Math.max(1, quantity - 1))}>−</button><b>{quantity}</b><button onClick={() => setQuantity(Math.min(99, quantity + 1))}>+</button></div>
          </div>
          <div className="estimate">
            <div className="estimate-top"><span>ESTIMATED QUOTE</span><span className="estimate-tag">PREVIEW ONLY</span></div>
            <div className="price">{estimatedCost === null ? "—" : `₹${fmt(estimatedCost * quantity, 0)}`}</div>
            <div className="estimate-grid">
              <div><small>Material</small><b>{grams === null ? "—" : `${fmt(grams, 1)} g / pc`}</b></div>
              <div><small>Print time</small><b>{printHours === null ? "—" : `${fmt(printHours * quantity, 1)} hrs`}</b></div>
              <div><small>Layers</small><b>{layers === null ? "—" : layers.toLocaleString()}</b></div>
              <div><small>Model volume</small><b>{solidCm3 === null ? "—" : `${fmt(solidCm3, 2)} cm³`}</b></div>
            </div>
            <p className="disclaimer">Rough planning estimate, not a slicer result. Actual material use and print time depend on geometry, supports, nozzle, printer profile and toolpaths.</p>
          </div>
          <div className="status" role="status">{status}</div>
        </aside>
      </section>

      <section className="stats-strip">
        <div><span>MODEL WIDTH</span><b>{modelStats ? `${fmt(modelStats.x)} mm` : "—"}</b></div>
        <div><span>MODEL HEIGHT</span><b>{modelStats ? `${fmt(modelStats.y)} mm` : "—"}</b></div>
        <div><span>MODEL DEPTH</span><b>{modelStats ? `${fmt(modelStats.z)} mm` : "—"}</b></div>
        <div><span>FILE</span><b>{modelStats ? "Loaded" : "Awaiting upload"}</b></div>
      </section>

      <section className="how" id="how">
        <div><div className="eyebrow">A SMALL FIRST STEP</div><h2>From file to<br /><em>first estimate.</em></h2></div>
        <p>This prototype runs model parsing and 3D rendering locally in your browser. No account, upload server or database is required. Next step: connect a real slicing engine for dependable G-code, filament and print-time estimates.</p>
      </section>
      <footer><b>PrintLab</b><span>Experimental 3D printing configurator · Not a production quoting tool</span></footer>
    </main>
  );
}
