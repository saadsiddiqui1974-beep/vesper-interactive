import * as THREE from 'three';
import './style.css';

const canvas = document.querySelector('#scene');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(max-width: 700px)').matches;
const COUNT = mobile ? 6000 : 18000;
let renderer, scene, camera, points, material, raf = 0, resizeObserver, visible = true, paused = false;
let pointer = new THREE.Vector3(9, 9, 9), pointerActive = 0;
const pointerRaycaster = new THREE.Raycaster();
const pointerHit = new THREE.Vector3();
const pointerSphere = new THREE.Sphere(new THREE.Vector3(), 1.72);

function seeded(i, salt = 0) {
  const x = Math.sin((i + 1) * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Evenly distribute particles over the original true 3D spherical surface.
function orbPoint(i) {
  const y = 1 - (i / (COUNT - 1)) * 2;
  const rxy = Math.sqrt(Math.max(0, 1 - y * y));
  const a = i * Math.PI * (3 - Math.sqrt(5));
  const r = 1.58 + (seeded(i, 1) - .5) * .025;
  return [Math.cos(a) * rxy * r, y * r, Math.sin(a) * rxy * r];
}
function galaxyPoint(i) {
  const arm = i % 3, t = seeded(i, 7);
  const radius = .12 + Math.pow(t, .72) * 1.72;
  const angle = radius * 2.7 + arm * Math.PI * 2 / 3 + (seeded(i, 8) - .5) * .32;
  const spread = (seeded(i, 9) - .5) * (.12 + radius * .12);
  return [Math.cos(angle) * radius, spread + Math.sin(radius * 2.1) * .08, Math.sin(angle) * radius * .72];
}
function brainPoint(i) {
  const side = i % 2 ? 1 : -1;
  const u = seeded(i, 11) * Math.PI * 2;
  const v = (seeded(i, 12) * 2 - 1) * 1.32;
  const lobeX = side * (.48 + .48 * Math.cos(v));
  const lobeY = Math.sin(v) * 1.05;
  const lobeZ = Math.sin(u) * Math.cos(v) * .78;
  const fold = .075 * Math.sin(u * 9 + v * 5) + .035 * Math.cos(u * 15 - v * 3);
  return [lobeX + side * fold, lobeY + fold, lobeZ + fold * Math.sin(u * 4)];
}

function buildScene() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.25 : 1.7));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(38, canvas.clientWidth / canvas.clientHeight, .1, 100);
    camera.position.z = 7.2;

    const positions = new Float32Array(COUNT * 3);
    const galaxyPositions = new Float32Array(COUNT * 3);
    const brainPositions = new Float32Array(COUNT * 3);
    const phase = new Float32Array(COUNT);
    const sizes = new Float32Array(COUNT);
    const colors = new Float32Array(COUNT * 3);
    const ringViolet = new THREE.Color('#9A78F4');
    const ringBlue = new THREE.Color('#536FE8');
    const ringCyan = new THREE.Color('#42BDEB');
    const ringMint = new THREE.Color('#70E8D5');

    for (let i = 0; i < COUNT; i++) {
      const point = orbPoint(i);
      positions.set(point, i * 3);
      galaxyPositions.set(galaxyPoint(i), i * 3);
      brainPositions.set(brainPoint(i), i * 3);
      phase[i] = seeded(i, 2);
      sizes[i] = 1.2 + seeded(i, 3) * 1.3;
      const gradient = THREE.MathUtils.clamp((point[1] / 1.58 + 1) * .5, 0, 1);
      const color = ringViolet.clone()
        .lerp(ringBlue, THREE.MathUtils.smoothstep(gradient, .12, .42))
        .lerp(ringCyan, THREE.MathUtils.smoothstep(gradient, .42, .68))
        .lerp(ringMint, THREE.MathUtils.smoothstep(gradient, .68, .96));
      color.multiplyScalar(.92 + seeded(i, 5) * .12);
      colors.set([color.r, color.g, color.b], i * 3);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aGalaxy', new THREE.BufferAttribute(galaxyPositions, 3));
    geometry.setAttribute('aBrain', new THREE.BufferAttribute(brainPositions, 3));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uPixelRatio: { value: renderer.getPixelRatio() },
        uPointer: { value: new THREE.Vector3(9, 9, 9) }, uPointerActive: { value: 0 },
        uReduced: { value: reducedMotion ? 1 : 0 }, uMorph: { value: 0 }, uMorphFrom: { value: 0 }
      },
      vertexShader: `
        attribute float aPhase; attribute float aSize; attribute vec3 color;
        attribute vec3 aGalaxy; attribute vec3 aBrain;
        varying vec3 vColor; varying float vAlpha;
        uniform float uTime; uniform float uPixelRatio; uniform float uMorph; uniform float uMorphFrom;
        uniform vec3 uPointer; uniform float uPointerActive; uniform float uReduced;
        void main(){
          vColor = color;
          vec3 target = uMorphFrom < .5 ? position : (uMorphFrom < 1.5 ? aGalaxy : aBrain);
          vec3 nextTarget = uMorph < .5 ? position : (uMorph < 1.5 ? aGalaxy : aBrain);
          vec3 p = position;
          float m = clamp(uMorph, 0.0, 2.0);
          if(m <= 1.0) p = mix(position, aGalaxy, smoothstep(0.0, 1.0, m));
          else p = mix(aGalaxy, aBrain, smoothstep(1.0, 2.0, m));
          float pulse = sin(uTime * .65 + aPhase * 6.283) * .012 * (1.0 - uReduced);
          p += normalize(p) * pulse;
          // Determine the visible hemisphere in view space, as in the original sphere interaction.
          vec3 surfaceNormal = normalize(p);
          vec4 initialViewPos = modelViewMatrix * vec4(p, 1.0);
          vec3 viewNormal = normalize(mat3(modelViewMatrix) * surfaceNormal);
          float facingCamera = dot(viewNormal, normalize(-initialViewPos.xyz));
          float frontFace = smoothstep(.02, .28, facingCamera);
          float d = distance(p, uPointer);
          float influence = (1.0 - smoothstep(.015, .58, d)) * uPointerActive * frontFace;
          float cavity = pow(influence, 1.35);
          float rim = smoothstep(.12, .34, d) * (1.0 - smoothstep(.34, .62, d)) * uPointerActive * frontFace;

          // Push nearby particles sideways across the sphere surface,
          // creating a small moving clearance that follows the pointer.
          vec3 tangentAway = p - uPointer;
          tangentAway -= surfaceNormal * dot(tangentAway, surfaceNormal);
          float tangentLength = length(tangentAway);
          vec3 pushDirection = tangentAway / max(tangentLength, 0.0001);
          float clearance = (1.0 - smoothstep(.025, .43, d)) * uPointerActive * frontFace;
          p += pushDirection * clearance * .46;

          // Keep a subtle central depression and a soft particle ridge.
          // Both effects stay on the camera-facing hemisphere only.
          p -= surfaceNormal * (cavity * .24 - rim * .075);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uPixelRatio * (7.2 / max(1.0, -mv.z));
          vAlpha = .92 + .08 * (1.0 - smoothstep(-1.7, 1.7, p.z));
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main(){
          vec2 uv = gl_PointCoord - .5;
          float d = length(uv);
          if(d > .5) discard;
          float core = 1.0 - smoothstep(.08, .5, d);
          float glow = exp(-d * 10.0) * .22;
          gl_FragColor = vec4(vColor, (core * .88 + glow) * vAlpha);
        }`
    });

    points = new THREE.Points(geometry, material);
    // Match the reference composition: a smaller, centered orb with a slight lower bias.
    points.scale.setScalar(mobile ? .82 : .9);
    points.position.set(mobile ? 0 : .62, mobile ? -.05 : -.12, 0);
    scene.add(points);


    const resize = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
      points.position.set(w < 700 ? 0 : .62, w < 700 ? -.05 : -.12, 0);
    };
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    return true;
  } catch (error) {
    console.warn('WebGL unavailable; showing static fallback.', error);
    canvas.classList.add('scene-fallback');
    document.querySelector('.particle-fallback')?.removeAttribute('hidden');
    return false;
  }
}

let currentShape = 0, morphFrom = 0, morphTo = 0, morphStarted = 0;
let manualShapeUntil = 0;
const shapeButtons = [...document.querySelectorAll('[data-shape]')];
const shapeNames = ['BREATHING ORB','SPIRAL GALAXY','THINKING MIND'];
function setShape(index, now = performance.now()) {
  morphFrom = currentShape;
  morphTo = index;
  morphStarted = now;
  currentShape = index;
  manualShapeUntil = now + 12000;
  shapeButtons.forEach((b,i)=>b.classList.toggle('is-active',i===index));
  const label = shapeNames[index];
  const name = document.querySelector('#shape-name');
  const counter = document.querySelector('#state-index');
  if(name) name.textContent = label;
  if(counter) counter.textContent = `0${index+1} — ${label}`;
  if(material) material.uniforms.uMorph.value = index;
}
function updateMorph(now) {
  if(now > manualShapeUntil && now - morphStarted > 6500) {
    const next = (currentShape + 1) % 3;
    setShape(next, now);
    manualShapeUntil = now + 6500;
  }
  const t = THREE.MathUtils.clamp((now - morphStarted) / 1800, 0, 1);
  const eased = t*t*(3-2*t);
  material.uniforms.uMorph.value = morphFrom + (morphTo - morphFrom) * eased;
}
shapeButtons.forEach(button => button.addEventListener('click',()=>setShape(Number(button.dataset.shape))));
const pauseButton = document.querySelector('#pause-motion');
pauseButton?.addEventListener('click', () => {
  paused = !paused;
  pauseButton.textContent = paused ? 'RESUME' : 'PAUSE MOTION';
  pauseButton.setAttribute('aria-pressed', String(paused));
  if (!paused) startLoop();
});

function startLoop() {
  if (raf || !renderer || reducedMotion || paused || !visible) return;
  const tick = now => {
    raf = 0;
    if (!renderer || paused || !visible) return;
    material.uniforms.uTime.value = now * .001;
    updateMorph(now);
    material.uniforms.uPointer.value.copy(pointer);
    material.uniforms.uPointerActive.value = pointerActive;
    points.rotation.y = now * .000075;
    points.rotation.x = Math.sin(now * .00011) * .075;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

const webglReady = buildScene();
if (webglReady) {
  if (reducedMotion) renderer.render(scene, camera);
  else startLoop();
}

canvas.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1
  );
  pointerRaycaster.setFromCamera(ndc, camera);
  // Transform the camera ray into orb-local space, then intersect the original sphere.
  points.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(points.matrixWorld).invert();
  const localRay = pointerRaycaster.ray.clone().applyMatrix4(inverse);
  const hit = localRay.intersectSphere(pointerSphere, pointerHit);
  if (hit) {
    pointer.copy(hit);
    pointerActive = 1;
  } else {
    pointerActive = 0;
    pointer.set(9, 9, 9);
  }
}, { passive: true });
canvas.addEventListener('pointerleave', () => { pointerActive = 0; pointer.set(9, 9, 9); });

const visibility = new IntersectionObserver(entries => {
  visible = entries[0].isIntersecting;
  if (!visible && raf) { cancelAnimationFrame(raf); raf = 0; }
  else startLoop();
}, { threshold: .01 });
visibility.observe(document.querySelector('.hero'));

document.addEventListener('visibilitychange', () => {
  if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; }
  else startLoop();
});

const menu = document.querySelector('.menu-toggle');
const nav = document.querySelector('.nav-links');
menu?.addEventListener('click', () => {
  const open = menu.getAttribute('aria-expanded') === 'true';
  menu.setAttribute('aria-expanded', String(!open));
  nav.classList.toggle('is-open', !open);
});
nav?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
  nav.classList.remove('is-open');
  menu.setAttribute('aria-expanded', 'false');
}));

const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
  if (entry.isIntersecting) { entry.target.classList.add('is-visible'); reveal.unobserve(entry.target); }
}), { threshold: .14 });
document.querySelectorAll('.manifesto-content,.services-heading,.service-row,.work-intro,.work-card,.contact>.eyebrow,.contact>h2,.contact-link').forEach(el => {
  el.classList.add('reveal');
  reveal.observe(el);
});
const links = [...document.querySelectorAll('.nav-links a')];
const sections = [...document.querySelectorAll('main section[id]')];
const spy = new IntersectionObserver(entries => entries.forEach(entry => {
  if (entry.isIntersecting) links.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + entry.target.id));
}), { rootMargin: '-35% 0px -55% 0px' });
sections.forEach(section => spy.observe(section));

window.addEventListener('pagehide', () => {
  if (raf) cancelAnimationFrame(raf);
  resizeObserver?.disconnect();
  visibility.disconnect();
  reveal.disconnect();
  spy.disconnect();
  points?.geometry?.dispose();
  material?.dispose();
  renderer?.dispose();
}, { once: true });

