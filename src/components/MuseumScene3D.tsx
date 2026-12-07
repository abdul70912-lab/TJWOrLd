import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Compass, Eye, Play, Square } from 'lucide-react';
import { AppSection, LanguageCode } from '../types/museum';
import { t } from '../lib/i18n';

export type WingId = 'overview' | 'personal' | 'history' | 'village' | 'community' | 'incidents';

interface WingPreset {
  id: WingId;
  label: string;
  section: AppSection | null;
  caption: string;
  camPos: [number, number, number];
  target: [number, number, number];
  portalPos?: [number, number, number];
  accentHex: number;
  accentCss: string;
}

const WING_PRESETS: WingPreset[] = [
  {
    id: 'overview',
    label: 'Grand Atrium',
    section: null,
    caption: 'Central Rotunda — Orbit freely or select any holographic pavilion to enter.',
    camPos: [0, 5.8, 15.5],
    target: [0, 1.8, 0],
    accentHex: 0x22d3ee,
    accentCss: '#22d3ee',
  },
  {
    id: 'personal',
    label: 'My Museum',
    section: 'my-museum',
    caption: 'Personal Vault — Photos, videos, PDFs, documents, audio & APK archives.',
    camPos: [-6.8, 3.2, 6.2],
    target: [-7.5, 2.0, -3.5],
    portalPos: [-7.5, 0, -3.5],
    accentHex: 0x22d3ee,
    accentCss: '#22d3ee',
  },
  {
    id: 'history',
    label: 'History Hall',
    section: 'history',
    caption: 'History Museum — Verified heritage timelines, civic milestones & manuscripts.',
    camPos: [-3.0, 3.3, -2.5],
    target: [-3.8, 2.1, -8.8],
    portalPos: [-3.8, 0, -8.8],
    accentHex: 0xe5b84b,
    accentCss: '#e5b84b',
  },
  {
    id: 'village',
    label: 'My Village',
    section: 'village',
    caption: 'Village Pavilion — Landscapes, streets, traditions & community memory.',
    camPos: [3.0, 3.3, -2.5],
    target: [3.8, 2.1, -8.8],
    portalPos: [3.8, 0, -8.8],
    accentHex: 0xa78bfa,
    accentCss: '#a78bfa',
  },
  {
    id: 'community',
    label: 'Friends & Feed',
    section: 'feed',
    caption: 'Community Observatory — Public feed, friends galleries & live messaging.',
    camPos: [6.8, 3.2, 6.2],
    target: [7.5, 2.0, -3.5],
    portalPos: [7.5, 0, -3.5],
    accentHex: 0x38bdf8,
    accentCss: '#38bdf8',
  },
  {
    id: 'incidents',
    label: 'Incidents',
    section: 'incidents',
    caption: 'Incidents Archive — Respectful public-interest records & safety awareness.',
    camPos: [0, 3.6, -4.5],
    target: [0, 2.2, -11.2],
    portalPos: [0, 0, -11.2],
    accentHex: 0xf59e0b,
    accentCss: '#f59e0b',
  },
];

// Reusable math helpers outside animation loop (zero per-frame GC)
const _targetCam = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

function createMarbleFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(256, 256, 24, 256, 256, 256);
  grad.addColorStop(0, '#0d1532');
  grad.addColorStop(0.55, '#070c20');
  grad.addColorStop(1, '#040713');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural grid & gold inlay veins
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.10)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(229, 184, 75, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(256, 256, 175, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(256, 256, 95, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createHologramPanelTexture(title: string, subtitle: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 512, 320);
  bg.addColorStop(0, 'rgba(10, 18, 44, 0.94)');
  bg.addColorStop(1, 'rgba(19, 14, 46, 0.94)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 492, 300);

  ctx.fillStyle = accent;
  ctx.font = '600 18px sans-serif';
  ctx.fillText('MEMORY MUSEUM WING', 34, 58);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 40px Georgia, serif';
  ctx.fillText(title, 34, 128);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '20px sans-serif';
  const words = subtitle.split(' ');
  let line = '';
  let y = 180;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 440) {
      ctx.fillText(line, 34, y);
      line = w;
      y += 30;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, 34, y);

  ctx.fillStyle = accent;
  ctx.font = '600 18px sans-serif';
  ctx.fillText('Click to Enter Exhibition →', 34, 278);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftParticleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.35, 'rgba(186, 230, 253, 0.7)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Composite procedural lotus flower (stem + receptacle + 8 petals + glowing pistil)
function buildLotusFlower(petalColor: number, scale = 1): THREE.Group {
  const flower = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x164e63, roughness: 0.65, metalness: 0.1 });
  const petalMat = new THREE.MeshStandardMaterial({
    color: petalColor,
    emissive: petalColor,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.8,
    roughness: 0.2,
    metalness: 0.6,
  });

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.45, 8), stemMat);
  stem.position.y = 0.225;
  flower.add(stem);

  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.34, 0.03, 16),
    new THREE.MeshStandardMaterial({ color: 0x0f3b4c, roughness: 0.7, metalness: 0.1 }),
  );
  pad.position.y = 0.015;
  flower.add(pad);

  const petalGeo = new THREE.ConeGeometry(0.11, 0.34, 5);
  petalGeo.scale(1, 1, 0.32);
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const petal = new THREE.Mesh(petalGeo, petalMat);
    petal.position.set(Math.cos(angle) * 0.14, 0.48, Math.sin(angle) * 0.14);
    petal.rotation.y = -angle + Math.PI / 2;
    petal.rotation.x = 0.72;
    flower.add(petal);
  }

  const pistil = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), coreMat);
  pistil.position.y = 0.49;
  flower.add(pistil);

  flower.scale.setScalar(scale);
  return flower;
}

interface MuseumScene3DProps {
  lang: LanguageCode;
  onSelectSection: (section: AppSection) => void;
  onFallbackTo2D: () => void;
}

export const MuseumScene3D: React.FC<MuseumScene3DProps> = ({
  lang,
  onSelectSection,
  onFallbackTo2D,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [activeWing, setActiveWing] = useState<WingId>('overview');
  const [hoveredWing, setHoveredWing] = useState<WingId | null>(null);
  const [tourActive, setTourActive] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const activeWingRef = useRef<WingId>('overview');
  const tourActiveRef = useRef(false);
  const transitionActiveRef = useRef(false);
  const onSelectSectionRef = useRef(onSelectSection);
  const onFallbackRef = useRef(onFallbackTo2D);

  useEffect(() => {
    onSelectSectionRef.current = onSelectSection;
  }, [onSelectSection]);

  useEffect(() => {
    onFallbackRef.current = onFallbackTo2D;
  }, [onFallbackTo2D]);

  const selectCameraPreset = (wingId: WingId) => {
    activeWingRef.current = wingId;
    transitionActiveRef.current = true;
    setActiveWing(wingId);
  };

  useEffect(() => {
    tourActiveRef.current = tourActive;
    if (!tourActive) return;
    const order: WingId[] = ['personal', 'history', 'village', 'community', 'incidents', 'overview'];
    let idx = 0;
    selectCameraPreset(order[0]);
    const timer = window.setInterval(() => {
      idx = (idx + 1) % order.length;
      selectCameraPreset(order[idx]);
    }, 4800);
    return () => window.clearInterval(timer);
  }, [tourActive]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL cleanly without touching UI or layout
    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      onFallbackRef.current();
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || 560;

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050816);
    scene.fog = new THREE.FogExp2(0x050816, 0.024);

    // Mandatory RoomEnvironment IBL (fall back gracefully if shader compile fails)
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {
      // Proceed without PMREM environment on restricted GPUs
    }

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 120);
    camera.position.set(0, 5.8, 15.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minPolarAngle = 0.25;
    controls.minDistance = 4;
    controls.maxDistance = 24;
    controls.target.set(0, 1.8, 0);
    controls.addEventListener('start', () => {
      transitionActiveRef.current = false;
      if (tourActiveRef.current) {
        setTourActive(false);
      }
    });

    // Warm/cool studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x1e1b4b, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfde68a, 1.8);
    keyLight.position.set(10, 18, 10);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -18;
      keyLight.shadow.camera.right = 18;
      keyLight.shadow.camera.top = 18;
      keyLight.shadow.camera.bottom = -18;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8b5cf6, 1.1);
    rimLight.position.set(-12, 10, -14);
    scene.add(rimLight);

    const disposables: Array<{ dispose: () => void }> = [];

    // Atrium Obsidian Marble Floor
    const floorTex = createMarbleFloorTexture();
    floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    disposables.push(floorTex);
    const floorGeo = new THREE.CircleGeometry(28, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.25,
      metalness: 0.35,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    disposables.push(floorGeo, floorMat);

    // Central Reflecting Pool (offset on Y to prevent Z-fighting)
    const poolGeo = new THREE.CircleGeometry(3.4, 48);
    const poolMat = new THREE.MeshPhysicalMaterial({
      color: 0x082f49,
      roughness: 0.08,
      metalness: 0.4,
      clearcoat: 1.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.025;
    scene.add(pool);
    disposables.push(poolGeo, poolMat);

    const goldRingGeo = new THREE.TorusGeometry(3.45, 0.06, 16, 72);
    const brushedGoldMat = new THREE.MeshPhysicalMaterial({
      color: 0xe5b84b,
      metalness: 0.92,
      roughness: 0.18,
      anisotropy: 0.8,
    });
    const poolRim = new THREE.Mesh(goldRingGeo, brushedGoldMat);
    poolRim.rotation.x = Math.PI / 2;
    poolRim.position.y = 0.06;
    scene.add(poolRim);
    disposables.push(goldRingGeo, brushedGoldMat);

    // Central Memory Spire (composite 5-part sculpture)
    const spireGroup = new THREE.Group();
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.25 });
    const plinth1 = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.35, 24), plinthMat);
    plinth1.position.y = 0.175;
    spireGroup.add(plinth1);

    const plinth2 = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.95, 0.55, 24), plinthMat);
    plinth2.position.y = 0.625;
    spireGroup.add(plinth2);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.08, 24), brushedGoldMat);
    collar.position.y = 0.94;
    spireGroup.add(collar);

    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0x67e8f9,
      emissive: 0x0891b2,
      emissiveIntensity: 0.55,
      roughness: 0.1,
      metalness: 0.2,
      clearcoat: 1.0,
    });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), crystalMat);
    crystal.position.y = 2.15;
    spireGroup.add(crystal);

    const astroRing1 = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.03, 12, 64), brushedGoldMat);
    astroRing1.position.y = 2.15;
    spireGroup.add(astroRing1);

    const astroRing2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.025, 12, 64),
      new THREE.MeshStandardMaterial({ color: 0x8b5cf6, emissive: 0x6d28d9, emissiveIntensity: 0.4, metalness: 0.7, roughness: 0.2 }),
    );
    astroRing2.position.y = 2.15;
    astroRing2.rotation.x = Math.PI / 3;
    spireGroup.add(astroRing2);

    scene.add(spireGroup);

    // Blooming glowing lotus flowers around the reflecting pool
    const flowerColors = [0xa78bfa, 0x22d3ee, 0xfbbf24, 0xc084fc, 0x38bdf8, 0xf472b6];
    const flowers: THREE.Group[] = [];
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const rad = 2.25 + (i % 2) * 0.6;
      const fl = buildLotusFlower(flowerColors[i % flowerColors.length], 0.85 + (i % 3) * 0.15);
      fl.position.set(Math.cos(ang) * rad, 0.03, Math.sin(ang) * rad);
      scene.add(fl);
      flowers.push(fl);
    }

    // Architectural Glowing Arches overhead
    for (let i = 0; i < 3; i++) {
      const archGeo = new THREE.TorusGeometry(11.5, 0.07, 10, 80, Math.PI);
      const archMat = new THREE.MeshStandardMaterial({
        color: i === 1 ? 0xe5b84b : 0x22d3ee,
        emissive: i === 1 ? 0xb45309 : 0x0e7490,
        emissiveIntensity: 0.65,
        metalness: 0.8,
        roughness: 0.2,
      });
      const arch = new THREE.Mesh(archGeo, archMat);
      arch.position.set(0, 0, -2 - i * 4.2);
      scene.add(arch);
      disposables.push(archGeo, archMat);
    }

    // Interactive Museum Wing Pavilions (3–12 part composite groups + proxy raycast hitboxes)
    const raycastTargets: THREE.Object3D[] = [];
    const portalCrystals: THREE.Mesh[] = [];

    WING_PRESETS.filter((w) => w.portalPos && w.section).forEach((wing) => {
      const [px, py, pz] = wing.portalPos!;
      const pavilion = new THREE.Group();
      pavilion.position.set(px, py, pz);
      pavilion.lookAt(0, 0, 2);

      // 1. Stepped stone pedestal
      const base = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.24, 1.4), plinthMat);
      base.position.y = 0.12;
      base.castShadow = true;
      base.receiveShadow = true;
      pavilion.add(base);

      // 2. Left & right columns
      const colGeo = new THREE.CylinderGeometry(0.11, 0.14, 3.2, 12);
      const leftCol = new THREE.Mesh(colGeo, brushedGoldMat);
      leftCol.position.set(-1.35, 1.72, 0);
      pavilion.add(leftCol);

      const rightCol = new THREE.Mesh(colGeo, brushedGoldMat);
      rightCol.position.set(1.35, 1.72, 0);
      pavilion.add(rightCol);

      // 3. Top arch lintel
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.18, 0.36), plinthMat);
      lintel.position.y = 3.38;
      pavilion.add(lintel);

      // 4. Holographic display screen
      const panelTex = createHologramPanelTexture(wing.label, wing.caption.split('—')[1]?.trim() || wing.caption, wing.accentCss);
      panelTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      disposables.push(panelTex);
      const panelMat = new THREE.MeshBasicMaterial({
        map: panelTex,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
      });
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.45, 1.55), panelMat);
      panel.position.set(0, 2.05, 0.05);
      pavilion.add(panel);
      disposables.push(panelMat);

      // 5. Floating wing beacon gem
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshStandardMaterial({
          color: wing.accentHex,
          emissive: wing.accentHex,
          emissiveIntensity: 0.85,
          roughness: 0.15,
          metalness: 0.4,
        }),
      );
      gem.position.set(0, 3.85, 0);
      pavilion.add(gem);
      portalCrystals.push(gem);

      // 6. Proxy hitbox on raycast layer 1
      const hitbox = new THREE.Mesh(
        new THREE.BoxGeometry(3.1, 3.8, 1.2),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hitbox.position.y = 1.9;
      hitbox.layers.set(1);
      hitbox.userData = { wingId: wing.id, section: wing.section };
      pavilion.add(hitbox);
      raycastTargets.push(hitbox);

      scene.add(pavilion);
    });

    // Animated particle starfield
    const particleCount = 420;
    const pPositions = new Float32Array(particleCount * 3);
    const pColors = new Float32Array(particleCount * 3);
    const palette = [
      new THREE.Color(0x22d3ee),
      new THREE.Color(0xe5b84b),
      new THREE.Color(0xa78bfa),
    ];
    for (let i = 0; i < particleCount; i++) {
      pPositions[i * 3] = (Math.random() - 0.5) * 34;
      pPositions[i * 3 + 1] = 0.6 + Math.random() * 11;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * 34;
      const c = palette[i % palette.length];
      pColors[i * 3] = c.r;
      pColors[i * 3 + 1] = c.g;
      pColors[i * 3 + 2] = c.b;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));
    const particleTex = createSoftParticleTexture();
    const particleMat = new THREE.PointsMaterial({
      size: 0.28,
      map: particleTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);
    disposables.push(particleGeo, particleTex, particleMat);

    // Raycaster setup on layer 1
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let lastHoverCheck = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;
      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(raycastTargets, false);
      if (hits.length > 0) {
        const wId = hits[0].object.userData.wingId as WingId;
        setHoveredWing(wId);
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoveredWing(null);
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) > 8) return; // Ignore orbit drags
      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(raycastTargets, false);
      if (hits.length > 0) {
        const section = hits[0].object.userData.section as AppSection | undefined;
        if (section) {
          onSelectSectionRef.current(section);
        }
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || 560;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Non-fatal; continue rendering
      }
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as Partial<WebGL2RenderingContext> | null;
      if (!gl || typeof gl.fenceSync !== 'function' || typeof gl.getSyncParameter !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE!, 0);
      gl.flush?.();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter!(sync, gl.SYNC_STATUS!);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync?.(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      try {
        const delta = Math.min(clock.getDelta(), 0.1);
        const elapsed = clock.getElapsedTime();

        // Animate central spire & celestial rings
        crystal.rotation.y += delta * 0.45;
        crystal.position.y = 2.15 + Math.sin(elapsed * 1.4) * 0.08;
        astroRing1.rotation.y += delta * 0.35;
        astroRing1.rotation.x = Math.sin(elapsed * 0.5) * 0.25;
        astroRing2.rotation.z -= delta * 0.3;

        for (let i = 0; i < portalCrystals.length; i++) {
          portalCrystals[i].rotation.y += delta * 0.9;
          portalCrystals[i].position.y = 3.85 + Math.sin(elapsed * 1.8 + i) * 0.08;
        }

        for (let i = 0; i < flowers.length; i++) {
          flowers[i].rotation.y = Math.sin(elapsed * 0.5 + i) * 0.08;
        }

        particles.rotation.y += delta * 0.025;

        // Smooth exponential camera preset damping
        if (transitionActiveRef.current) {
          const preset = WING_PRESETS.find((w) => w.id === activeWingRef.current) || WING_PRESETS[0];
          _targetCam.set(...preset.camPos);
          _targetLook.set(...preset.target);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCam.x, 3.6, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCam.y, 3.6, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCam.z, 3.6, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 4.2, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 4.2, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 4.2, delta);

          if (camera.position.distanceTo(_targetCam) < 0.05) {
            transitionActiveRef.current = false;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      } catch {
        disposed = true;
        onFallbackRef.current();
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, []);

  const currentPreset = WING_PRESETS.find((w) => w.id === (hoveredWing || activeWing)) || WING_PRESETS[0];

  if (contextLost) {
    return (
      <div className="p-8 rounded-2xl border border-amber-500/30 bg-[#090f24] text-center space-y-4">
        <p className="text-sm text-amber-200">3D graphics context paused by your browser.</p>
        <button
          type="button"
          onClick={onFallbackTo2D}
          className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-sm"
        >
          Switch to 2D Gallery
        </button>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[540px] sm:h-[620px] rounded-2xl overflow-hidden border border-slate-800/80 bg-[#050816]">
      {/* Isolated WebGL canvas container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal top-left museum title */}
      <div className="pointer-events-none absolute top-4 left-4 sm:top-6 sm:left-6 max-w-md z-10">
        <div
          className="px-4 py-3 rounded-xl border border-white/10"
          style={{ backgroundColor: 'rgba(5, 8, 22, 0.82)' }}
        >
          <p className="text-[11px] uppercase tracking-[0.2em] text-cyan-300 font-medium">
            Interactive 3D Sanctuary
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white text-balance">
            {t(lang, 'brand')}
          </h1>
          <p className="text-xs text-slate-300 mt-0.5">{currentPreset.caption}</p>
        </div>
      </div>

      {/* Collapsible unified bottom control dock (solid rgba surface, no backdrop-filter over WebGL) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[min(920px,94vw)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium text-slate-200 border border-white/15 hover:text-cyan-300 transition-colors whitespace-nowrap"
          style={{ backgroundColor: 'rgba(9, 15, 36, 0.92)' }}
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              {t(lang, 'showControls')}
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              {t(lang, 'hideControls')}
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div
            className="w-full rounded-xl border border-white/15 p-2.5 flex flex-wrap items-center justify-between gap-2"
            style={{ backgroundColor: 'rgba(9, 15, 36, 0.92)' }}
          >
            <div className="flex flex-wrap items-center gap-1">
              {WING_PRESETS.map((preset) => {
                const isActive = activeWing === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => selectCameraPreset(preset.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-cyan-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {currentPreset.section && (
                <button
                  type="button"
                  onClick={() => onSelectSection(currentPreset.section!)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-semibold hover:bg-amber-300 transition-colors whitespace-nowrap"
                >
                  <Compass className="w-3.5 h-3.5" />
                  Enter {currentPreset.label}
                </button>
              )}

              <button
                type="button"
                onClick={() => setTourActive((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                  tourActive
                    ? 'bg-violet-500/30 border-violet-400 text-violet-100'
                    : 'border-white/15 text-slate-200 hover:bg-white/10'
                }`}
              >
                {tourActive ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {tourActive ? t(lang, 'stopTour') : t(lang, 'guidedTour')}
              </button>

              <button
                type="button"
                onClick={onFallbackTo2D}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/15 text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                {t(lang, 'mode2D')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
