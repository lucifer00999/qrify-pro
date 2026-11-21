import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';

interface Hero3DStandeeProps {
  qrUrl: string;
  version: 'v1' | 'v2';
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  s.moveTo(x + radius, y);
  s.lineTo(x + width - radius, y);
  s.quadraticCurveTo(x + width, y, x + width, y + radius);
  s.lineTo(x + width, y + height - radius);
  s.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  s.lineTo(x + radius, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - radius);
  s.lineTo(x, y + radius);
  s.quadraticCurveTo(x, y, x + radius, y);
  return s;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
    grad.addColorStop(0, 'rgba(3, 10, 12, 0.78)');
    grad.addColorStop(0.55, 'rgba(3, 10, 12, 0.34)');
    grad.addColorStop(1, 'rgba(3, 10, 12, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

async function createQrPlaqueTexture(url: string): Promise<THREE.CanvasTexture> {
  const width = 768;
  const height = 960;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Warm porcelain plaque surface
  ctx.fillStyle = '#FEFCFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural border
  ctx.strokeStyle = '#E7E2F0';
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, width - 40, height - 40);

  // Top brand header
  ctx.fillStyle = '#7657F6';
  ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('THE ARBORETUM CAFE', width / 2, 84);

  ctx.fillStyle = '#7D768D';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText('PERMANENT TABLE QR', width / 2, 118);

  // Render crisp real QR matrix onto offscreen canvas
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, url, {
    width: 560,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#211B35',
      light: '#FFFFFF',
    },
  });

  // Crisp QR backing card
  const qrX = (width - 580) / 2;
  const qrY = 152;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrX, qrY, 580, 580);
  ctx.strokeStyle = '#E7E2F0';
  ctx.lineWidth = 3;
  ctx.strokeRect(qrX, qrY, 580, 580);
  ctx.drawImage(qrCanvas, qrX + 10, qrY + 10, 560, 560);

  // Bottom CTA band in Deep Obsidian Pine
  const ctaX = 76;
  const ctaY = 768;
  const ctaW = width - 152;
  const ctaH = 74;
  ctx.fillStyle = '#211B35';
  ctx.beginPath();
  ctx.roundRect(ctaX, ctaY, ctaW, ctaH, 16);
  ctx.fill();

  ctx.fillStyle = '#F7F5FB';
  ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('SCAN FOR LIVE MENU', width / 2, ctaY + 46);

  // Permanent ID footer
  ctx.fillStyle = '#7657F6';
  ctx.font = '600 21px "JetBrains Mono", monospace';
  ctx.fillText('/p/arboretum-menu-live', width / 2, 896);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createMenuSheetTexture(version: 'v1' | 'v2'): THREE.CanvasTexture {
  const width = 640;
  const height = 840;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const isV1 = version === 'v1';

  // Crisp paper background
  ctx.fillStyle = isV1 ? '#FEFCFF' : '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Header band
  ctx.fillStyle = isV1 ? '#7657F6' : '#211B35';
  ctx.fillRect(0, 0, width, 168);

  // Accent stripe
  ctx.fillStyle = isV1 ? '#C8BAFF' : '#D97706';
  ctx.fillRect(0, 162, width, 8);

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(isV1 ? 'LIVE EDITION · VERSION 01' : 'LIVE EDITION · VERSION 02', 44, 58);

  ctx.font = '800 38px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(isV1 ? 'Spring Cafe Menu' : 'Autumn Tasting Menu', 44, 110);

  ctx.fillStyle = isV1 ? '#ECE6FF' : '#FCD34D';
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Same Printed QR · Instant Cloud Swap', 44, 144);

  const rows = isV1
    ? [
        { name: 'Oat Milk Flat White', note: 'Single-origin Ethiopia', price: '$4.80' },
        { name: 'Avocado Sourdough', note: 'Heirloom tomato & dukkah', price: '$14.50' },
        { name: 'Almond Croissant', note: 'Twice-baked house frangipane', price: '$5.20' },
        { name: 'Matcha Tonic', note: 'Ceremonial Uji matcha, yuzu', price: '$6.00' },
      ]
    : [
        { name: 'Oat Milk Flat White', note: 'Updated seasonal roast', price: '$5.10' },
        { name: 'Truffle Mushroom Tartine', note: 'Wild chanterelles & thyme', price: '$16.20' },
        { name: 'Spiced Fig Brioche', note: 'Brown butter & honey glaze', price: '$5.80' },
        { name: 'Smoked Maple Latte', note: 'Vermont amber & espresso', price: '$6.40' },
      ];

  let y = 236;
  for (const row of rows) {
    ctx.fillStyle = '#211B35';
    ctx.font = '700 27px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(row.name, 44, y);

    ctx.fillStyle = isV1 ? '#7657F6' : '#B45309';
    ctx.font = '700 27px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(row.price, width - 44, y);

    ctx.fillStyle = '#7D768D';
    ctx.font = '400 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(row.note, 44, y + 32);

    ctx.strokeStyle = '#F0EDF7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(44, y + 56);
    ctx.lineTo(width - 44, y + 56);
    ctx.stroke();

    y += 112;
  }

  // Footer status box
  ctx.fillStyle = isV1 ? '#F5F1FF' : '#FFFBEB';
  ctx.beginPath();
  ctx.roundRect(44, 696, width - 88, 94, 16);
  ctx.fill();
  ctx.strokeStyle = isV1 ? '#DDD3FF' : '#FDE68A';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = isV1 ? '#7657F6' : '#B45309';
  ctx.font = '700 21px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('QR MATRIX: 100% IDENTICAL', 68, 738);

  ctx.fillStyle = '#635C75';
  ctx.font = '500 19px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Zero reprinting · Direct phone scan ready', 68, 768);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function Hero3DStandee({ qrUrl, version }: Hero3DStandeeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const versionRef = useRef<'v1' | 'v2'>(version);
  const swapAnimRef = useRef<{ targetSpin: number; pendingVersion: 'v1' | 'v2'; swapped: boolean }>({
    targetSpin: 0,
    pendingVersion: version,
    swapped: true,
  });
  const [webglFailed, setWebglFailed] = useState(false);

  // Trigger smooth 3D menu sheet flip whenever version prop changes
  useEffect(() => {
    if (version !== versionRef.current) {
      versionRef.current = version;
      swapAnimRef.current = {
        targetSpin: swapAnimRef.current.targetSpin + Math.PI * 2,
        pendingVersion: version,
        swapped: false,
      };
    }
  }, [version]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererInfo = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Software|Mesa|Microsoft Basic Render/i.test(rendererInfo);

    const getSize = () => ({
      width: Math.max(container.clientWidth || 520, 280),
      height: Math.max(container.clientHeight || 360, 260),
    });

    const { width: initW, height: initH } = getSize();
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = false; // Crisp studio contact shadow disc instead of expensive real-time shadow maps

    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Procedural PBR Studio Reflections via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(32, initW / initH, 0.1, 40);
    camera.position.set(0.35, 1.55, 6.2);
    camera.lookAt(0.18, 1.05, 0);

    // Three-point architectural studio lighting
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x0b161a, 0.8);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff6e5, 1.35);
    keyLight.position.set(3.5, 5.2, 4.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x2dd4bf, 1.25);
    rimLight.position.set(-4.2, 2.8, -2.6);
    scene.add(rimLight);

    const amberRim = new THREE.DirectionalLight(0xf59e0b, 0.8);
    amberRim.position.set(4.0, 1.2, -3.0);
    scene.add(amberRim);

    const disposables: { dispose: () => void }[] = [envRT];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    // Master showcase group (rotates gently with pointer)
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    // Subtle Studio Pedestal Ring
    const ringGeo = track(new THREE.RingGeometry(1.75, 1.79, 64));
    const ringMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x2dd4bf,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
      })
    );
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(0.1, 0.004, 0);
    stageGroup.add(ringMesh);

    // Soft Contact Shadow Disc under standee
    const shadowTex = track(createContactShadowTexture());
    const shadowGeo = track(new THREE.PlaneGeometry(3.2, 2.2));
    const shadowMat = track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      })
    );
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(-0.78, 0.002, 0.02);
    stageGroup.add(shadowPlane);

    // --------------------------------------------------------
    // ASSET 1: Permanent QR Tabletop Standee (Anchored, Left)
    // --------------------------------------------------------
    const standeeGroup = new THREE.Group();
    standeeGroup.position.set(-0.82, 0, 0.12);
    standeeGroup.rotation.y = 0.24;
    stageGroup.add(standeeGroup);

    const obsidianMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x102227,
        roughness: 0.34,
        metalness: 0.35,
      })
    );

    const champagneGoldMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd9a24c,
        roughness: 0.24,
        metalness: 0.88,
      })
    );

    const tealAccentMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x14b8a6,
        emissive: 0x0f766e,
        emissiveIntensity: 0.45,
        roughness: 0.28,
        metalness: 0.4,
      })
    );

    // 1. Weighted chamfered base plinth
    const plinthShape = createRoundedRectShape(1.88, 0.82, 0.14);
    const plinthGeo = track(
      new THREE.ExtrudeGeometry(plinthShape, {
        depth: 0.16,
        bevelEnabled: true,
        bevelThickness: 0.028,
        bevelSize: 0.028,
        bevelSegments: 3,
      })
    );
    plinthGeo.rotateX(Math.PI / 2);
    const plinth = new THREE.Mesh(plinthGeo, obsidianMat);
    plinth.position.set(0, 0.19, 0);
    standeeGroup.add(plinth);

    // 2. Burnished champagne-gold collar rail
    const collarGeo = track(new THREE.BoxGeometry(1.74, 0.075, 0.24));
    const collar = new THREE.Mesh(collarGeo, champagneGoldMat);
    collar.position.set(0, 0.22, -0.02);
    standeeGroup.add(collar);

    // 3. Angled anodized aluminum easel body
    const easelPivot = new THREE.Group();
    easelPivot.position.set(0, 0.24, -0.02);
    easelPivot.rotation.x = -0.17; // Ergonomic 10-degree scan tilt
    standeeGroup.add(easelPivot);

    const easelShape = createRoundedRectShape(1.66, 2.08, 0.11);
    const easelGeo = track(
      new THREE.ExtrudeGeometry(easelShape, {
        depth: 0.11,
        bevelEnabled: true,
        bevelThickness: 0.022,
        bevelSize: 0.022,
        bevelSegments: 3,
      })
    );
    const easelBody = new THREE.Mesh(easelGeo, obsidianMat);
    easelBody.position.set(0, 1.04, -0.06);
    easelPivot.add(easelBody);

    // 4. Fine emerald-teal architectural trim bar along bottom of bezel
    const trimGeo = track(new THREE.BoxGeometry(1.5, 0.026, 0.03));
    const trimBar = new THREE.Mesh(trimGeo, tealAccentMat);
    trimBar.position.set(0, 0.06, 0.072);
    easelPivot.add(trimBar);

    // 5. Recessed QR Plaque with crisp real QR CanvasTexture
    const qrPlaqueGeo = track(new THREE.PlaneGeometry(1.48, 1.85));
    const qrPlaqueMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.42,
        metalness: 0.04,
      })
    );
    const qrPlaque = new THREE.Mesh(qrPlaqueGeo, qrPlaqueMat);
    qrPlaque.position.set(0, 1.05, 0.076);
    easelPivot.add(qrPlaque);

    // 6. Optical emerald scan sweep line
    const scanBeamGeo = track(new THREE.PlaneGeometry(1.22, 0.032));
    const scanBeamMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x2dd4bf,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    const scanBeam = new THREE.Mesh(scanBeamGeo, scanBeamMat);
    scanBeam.position.set(0, 1.15, 0.084);
    easelPivot.add(scanBeam);

    // --------------------------------------------------------
    // ASSET 2: Floating Live Cloud Document Card (Right, Flips on v1/v2)
    // --------------------------------------------------------
    const docAnchor = new THREE.Group();
    docAnchor.position.set(1.18, 1.24, -0.12);
    docAnchor.rotation.y = -0.26;
    stageGroup.add(docAnchor);

    const docFlipGroup = new THREE.Group();
    docAnchor.add(docFlipGroup);

    const v1Tex = track(createMenuSheetTexture('v1'));
    const v2Tex = track(createMenuSheetTexture('v2'));

    // Card backing frame
    const cardShape = createRoundedRectShape(1.48, 1.94, 0.09);
    const cardGeo = track(
      new THREE.ExtrudeGeometry(cardShape, {
        depth: 0.045,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
      })
    );
    const cardBackingMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x162b30,
        roughness: 0.3,
        metalness: 0.55,
      })
    );
    const cardBacking = new THREE.Mesh(cardGeo, cardBackingMat);
    cardBacking.position.set(0, 0, -0.025);
    docFlipGroup.add(cardBacking);

    // Front live document sheet
    const docFaceGeo = track(new THREE.PlaneGeometry(1.38, 1.82));
    const docFaceMat = track(
      new THREE.MeshStandardMaterial({
        map: versionRef.current === 'v1' ? v1Tex : v2Tex,
        roughness: 0.38,
        metalness: 0.05,
      })
    );
    const docFaceFront = new THREE.Mesh(docFaceGeo, docFaceMat);
    docFaceFront.position.set(0, 0, 0.04);
    docFlipGroup.add(docFaceFront);

    // Back face during flip
    const docBackMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x0f766e,
        roughness: 0.35,
        metalness: 0.5,
      })
    );
    const docFaceBack = new THREE.Mesh(docFaceGeo, docBackMat);
    docFaceBack.position.set(0, 0, -0.042);
    docFaceBack.rotation.y = Math.PI;
    docFlipGroup.add(docFaceBack);

    // Subtle connecting optical link arc between Standee & Floating Menu
    const arcCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.02, 1.25, 0.16),
      new THREE.Vector3(0.24, 1.48, 0.18),
      new THREE.Vector3(0.46, 1.32, 0.0),
    ]);
    const arcGeo = track(new THREE.TubeGeometry(arcCurve, 28, 0.014, 8, false));
    const arcMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x2dd4bf,
        transparent: true,
        opacity: 0.55,
      })
    );
    const arcMesh = new THREE.Mesh(arcGeo, arcMat);
    stageGroup.add(arcMesh);

    // Subtle floating data node traveling along link
    const nodeGeo = track(new THREE.SphereGeometry(0.036, 12, 12));
    const nodeMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
      })
    );
    const dataNode = new THREE.Mesh(nodeGeo, nodeMat);
    stageGroup.add(dataNode);

    // Async real QR texture generation
    let cancelled = false;
    createQrPlaqueTexture(qrUrl)
      .then((tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        track(tex);
        qrPlaqueMat.map = tex;
        qrPlaqueMat.needsUpdate = true;
        renderer.render(scene, camera);
      })
      .catch(() => {
        // Fallback keeps clean white plaque
      });

    // Pointer interaction for subtle tactile 3D parallax
    let targetPtrX = 0;
    let targetPtrY = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (prefersReducedMotion || e.pointerType === 'touch') return;
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetPtrX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      targetPtrY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    const onPointerLeave = () => {
      targetPtrX = 0;
      targetPtrY = 0;
    };
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerleave', onPointerLeave);

    // Context lost safety
    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
      renderer.render(scene, camera);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // ResizeObserver for crisp layout adaptation
    const resizeObserver = new ResizeObserver(() => {
      const { width, height } = getSize();
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      renderer.render(scene, camera);
    });
    resizeObserver.observe(container);

    // Render loop with software-WebGL afterDraw pacing
    let rafId = 0;
    let timerId: number | null = null;
    let currentSpin = 0;
    let elapsed = 0;
    let lastTime = performance.now();

    const afterDraw = (fn: () => void) => {
      if (isSoftwareGl) {
        timerId = window.setTimeout(() => {
          rafId = requestAnimationFrame(fn);
        }, 120);
      } else {
        rafId = requestAnimationFrame(fn);
      }
    };

    const animate = () => {
      if (cancelled) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      if (!contextLost) {
        // Gentle pointer-driven parallax + idle breathing
        const idleY = prefersReducedMotion ? 0 : Math.sin(elapsed * 0.7) * 0.055;
        const goalRotY = targetPtrX * 0.22 + idleY;
        const goalRotX = targetPtrY * 0.08;
        stageGroup.rotation.y = THREE.MathUtils.damp(stageGroup.rotation.y, goalRotY, 5.5, dt);
        stageGroup.rotation.x = THREE.MathUtils.damp(stageGroup.rotation.x, goalRotX, 5.5, dt);

        // Smooth optical scan sweep over QR matrix
        if (!prefersReducedMotion) {
          const sweep = Math.sin(elapsed * 1.9);
          scanBeam.position.y = 1.18 + sweep * 0.44;
          scanBeamMat.opacity = 0.22 + (1 - Math.abs(sweep)) * 0.48;
        } else {
          scanBeamMat.opacity = 0;
        }

        // Smooth floating levitation + version flip on the Live Menu Sheet
        const anim = swapAnimRef.current;
        currentSpin = THREE.MathUtils.damp(currentSpin, anim.targetSpin, 6.2, dt);
        docFlipGroup.rotation.y = currentSpin;

        // Swap texture halfway through the flip (or immediately when reduced motion)
        if (!anim.swapped && (prefersReducedMotion || Math.abs(anim.targetSpin - currentSpin) < Math.PI * 1.25)) {
          docFaceMat.map = anim.pendingVersion === 'v1' ? v1Tex : v2Tex;
          docFaceMat.needsUpdate = true;
          anim.swapped = true;
        }

        const floatY = prefersReducedMotion ? 0 : Math.sin(elapsed * 1.45) * 0.075;
        const spinLift = Math.min(0.18, Math.abs(anim.targetSpin - currentSpin) * 0.045);
        docAnchor.position.y = 1.22 + floatY + spinLift;

        // Data packet gliding along the optical link arc from QR to Menu Sheet
        const t = prefersReducedMotion ? 0.5 : (elapsed * 0.48) % 1;
        arcCurve.getPointAt(t, dataNode.position);

        renderer.render(scene, camera);
      }

      afterDraw(animate);
    };

    // Immediate first frame draw so viewport is never blank
    renderer.render(scene, camera);
    afterDraw(animate);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (timerId !== null) window.clearTimeout(timerId);
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      for (const item of disposables) {
        item.dispose();
      }
      renderer.dispose();
    };
  }, [qrUrl]);

  if (webglFailed) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#211B35] text-white p-6 text-center">
        <QrCode className="w-14 h-14 text-[#C8BAFF] mb-3" />
        <p className="font-display text-base font-bold">Permanent QR Standee Preview</p>
        <p className="text-xs text-slate-300 mt-1">
          Live Edition: {version === 'v1' ? 'Spring Menu (v1)' : 'Autumn Menu (v2)'} · Unchanged QR
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      aria-label="Interactive 3D permanent QR standee and live updating digital menu sheet"
      className="w-full h-full cursor-grab active:cursor-grabbing select-none"
    />
  );
}
