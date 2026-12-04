import * as THREE from 'three';
import './style.css';

const canvas = document.querySelector('#scene');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobileQuery = window.matchMedia('(max-width: 700px)');
let mobile = mobileQuery.matches;
let renderer, scene, camera, points, material, raf = 0, resizeObserver;
let pageVisible = !document.hidden;
let pointerActive = 0;
const pointer = new THREE.Vector3(9, 9, 9);
const raycaster = new THREE.Raycaster();
const pointerPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const pointerHit = new THREE.Vector3();
const COUNT = mobile ? 36000 : 91000;
const clamp = THREE.MathUtils.clamp;

function seeded(i, salt = 0) {
  const n = Math.sin((i + 1) * 127.1 + salt * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function galaxyPoint(i) {
  const r0 = Math.pow(seeded(i, 1), .68) * 2.42;
  const arm = i % 4;
  const a = r0 * 2.05 + arm * Math.PI * .5 + (seeded(i, 2) - .5) * (.24 + r0 * .055);
  const thickness = (seeded(i, 3) - .5) * (.055 + r0 * .12);
  const y = thickness + Math.sin(a * 2.1 + r0) * .035;
  const x = Math.cos(a) * r0;
  const z = Math.sin(a) * r0 * .57;
  return [x, y, z];
}
function linePoint(i) {
  const x = (seeded(i, 4) - .5) * 5.5;
  const spread = .025 + Math.pow(Math.abs(x) / 2.75, 1.7) * .16;
  return [x, (seeded(i, 5) - .5) * spread, (seeded(i, 6) - .5) * spread * 1.6];
}
function brainPoint(i) {
  const u = seeded(i, 7) * Math.PI * 2;
  const v = Math.acos(2 * seeded(i, 8) - 1);
  const ny = Math.cos(v);
  const radial = Math.sin(v);
  const side = seeded(i, 9) > .5 ? 1 : -1;
  const x0 = Math.cos(u) * radial;
  const z0 = Math.sin(u) * radial;
  const folds = .055 * Math.sin(u * 13 + v * 7) + .028 * Math.sin(u * 21 - v * 11);
  let x = x0 * 1.28;
  let y = ny * .91;
  let z = z0 * .66 + side * .035;
  const seam = Math.exp(-Math.pow(z0 / .11, 2));
  z += side * (.10 + folds * .55) * (1 - seam);
  x += folds * Math.cos(u * 3);
  y += folds * Math.sin(u * 2.4);
  // A smaller cerebellum and tapered brain stem are woven into the same cloud.
  const part = seeded(i, 10);
  if (part > .91) {
    const q = (part - .91) / .09;
    x = .63 + (seeded(i, 11) - .5) * (.72 - q * .3);
    y = -.62 - q * .35 + (seeded(i, 12) - .5) * .32;
    z = (seeded(i, 13) - .5) * .75;
    const ridges = .045 * Math.sin(x * 28 + y * 17);
    x += ridges; y += ridges;
  } else if (part > .86) {
    x = .12 + (seeded(i, 14) - .5) * .28;
    y = -1.02 - seeded(i, 15) * .58;
    z = (seeded(i, 16) - .5) * .25;
  }
  return [x, y, z];
}
function makeColor(i, brain, galaxy) {
  const violet = new THREE.Color('#7656e9');
  const blue = new THREE.Color('#62a9ee');
  const cyan = new THREE.Color('#8be9e3');
  const mint = new THREE.Color('#6af0c5');
  const gy = galaxy[1];
  const r = Math.hypot(galaxy[0], galaxy[2]);
  let c = violet.clone().lerp(blue, clamp((gy + .16) * 2.8, 0, 1));
  c.lerp(cyan, clamp((r - .65) / 1.55, 0, 1) * .65);
  c.lerp(mint, clamp((r - 1.25) / 1.25, 0, 1) * .75);
  const by = brain[1];
  const brainColor = violet.clone().lerp(blue, clamp((by + .65) * .9, 0, 1));
  brainColor.lerp(cyan, clamp((by + .1) * 1.2, 0, 1) * .75);
  brainColor.lerp(mint, clamp((by - .05) * 1.35, 0, 1) * .92);
  const glow = Math.exp(-((brain[0] + .72) ** 2 * 13 + (brain[1] + .1) ** 2 * 24 + brain[2] ** 2 * 8));
  brainColor.lerp(new THREE.Color('#a9fff1'), glow * .92);
  const mix = c.lerp(brainColor, .45);
  mix.multiplyScalar(.72 + seeded(i, 17) * .6);
  return [mix.r, mix.g, mix.b];
}
function buildScene() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !mobile, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.6));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, .1, 80);
    camera.position.set(0, 0, 7.6);

    const base = new Float32Array(COUNT * 3);
    const line = new Float32Array(COUNT * 3);
    const brain = new Float32Array(COUNT * 3);
    const colors = new Float32Array(COUNT * 3);
    const sizes = new Float32Array(COUNT);
    const seeds = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      const g = galaxyPoint(i), l = linePoint(i), b = brainPoint(i);
      base.set(g, i * 3); line.set(l, i * 3); brain.set(b, i * 3);
      colors.set(makeColor(i, b, g), i * 3);
      sizes[i] = 1.0 + seeded(i, 18) * 1.5;
      seeds[i] = seeded(i, 19);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(base, 3));
    geometry.setAttribute('aLine', new THREE.BufferAttribute(line, 3));
    geometry.setAttribute('aBrain', new THREE.BufferAttribute(brain, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uPixelRatio: { value: renderer.getPixelRatio() },
        uMorph: { value: 0 }, uPointer: { value: pointer.clone() },
        uPointerActive: { value: 0 }, uReduced: { value: reducedMotion ? 1 : 0 }
      },
      vertexShader: `
        attribute vec3 aLine; attribute vec3 aBrain; attribute vec3 aColor;
        attribute float aSize; attribute float aSeed;
        varying vec3 vColor; varying float vAlpha;
        uniform float uTime; uniform float uPixelRatio; uniform float uMorph;
        uniform vec3 uPointer; uniform float uPointerActive; uniform float uReduced;
        void main() {
          vColor = aColor;
          float m = clamp(uMorph, 0.0, 2.0);
          vec3 p;
          if (m < 1.0) p = mix(position, aLine, smoothstep(0.0, 1.0, m));
          else p = mix(aLine, aBrain, smoothstep(1.0, 2.0, m));
          float breathe = sin(uTime * .8 + aSeed * 6.283) * .009 * (1.0 - uReduced);
          p += normalize(p + vec3(.0001)) * breathe;
          vec3 normal = normalize(p + vec3(.0001));
          float front = smoothstep(-.08, .45, p.z);
          float d = distance(p.xy, uPointer.xy);
          float influence = (1.0 - smoothstep(.025, .52, d)) * uPointerActive * front;
          vec2 away = normalize(p.xy - uPointer.xy + vec2(.0001));
          p.xy += away * influence * .23;
          p.z -= influence * .12;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float perspective = 7.6 / max(1.0, -mv.z);
          gl_PointSize = aSize * uPixelRatio * perspective * (1.0 + influence * .9);
          vAlpha = .76 + .24 * aSeed;
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - .5;
          float d = length(uv);
          if (d > .5) discard;
          float core = 1.0 - smoothstep(.04, .48, d);
          float glow = exp(-d * 10.0) * .35;
          gl_FragColor = vec4(vColor, (core * .78 + glow) * vAlpha);
        }`
    });
    points = new THREE.Points(geometry, material);
    points.rotation.x = 1.12;
    scene.add(points);
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(document.documentElement);
    resize();
    return true;
  } catch (error) {
    console.error('VESPER WebGL initialisation failed:', error);
    canvas.classList.add('is-fallback');
    return false;
  }
}
function resize() {
  if (!renderer || !camera) return;
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.6));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (material) material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
}
let targetMorph = 0;
function readScroll() {
  const span = Math.max(1, window.innerHeight * .62);
  targetMorph = clamp((window.scrollY / span) * 2, 0, 2);
  if (reducedMotion && material && renderer) {
    material.uniforms.uMorph.value = targetMorph;
    renderer.render(scene, camera);
  }
}
window.addEventListener('scroll', readScroll, { passive: true });
window.addEventListener('resize', () => {
  const nextMobile = mobileQuery.matches;
  if (nextMobile !== mobile) location.reload();
  resize();
  readScroll();
}, { passive: true });
function animate(now) {
  raf = 0;
  if (!renderer || !pageVisible) return;
  const t = now * .001;
  material.uniforms.uTime.value = t;
  material.uniforms.uMorph.value += (targetMorph - material.uniforms.uMorph.value) * (reducedMotion ? 1 : .045);
  material.uniforms.uPointer.value.copy(pointer);
  material.uniforms.uPointerActive.value = pointerActive;
  if (!reducedMotion) {
    const brainTurn = clamp((material.uniforms.uMorph.value - .7) / .8, 0, 1);
    points.rotation.y = Math.sin(t * .18) * .13;
    points.rotation.x = 1.12 * (1 - brainTurn) + .035 * brainTurn + Math.sin(t * .12) * .018;
  }
  renderer.render(scene, camera);
  raf = requestAnimationFrame(animate);
}
function start() {
  if (!renderer || raf || !pageVisible) return;
  if (reducedMotion) {
    material.uniforms.uMorph.value = targetMorph;
    renderer.render(scene, camera);
    return;
  }
  raf = requestAnimationFrame(animate);
}
canvas.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
  const ndc = new THREE.Vector2(event.clientX / window.innerWidth * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  if (raycaster.ray.intersectPlane(pointerPlane, pointerHit)) {
    points.updateMatrixWorld(true);
    pointer.copy(points.worldToLocal(pointerHit.clone()));
    pointerActive = 1;
  }
}, { passive: true });
canvas.addEventListener('pointerleave', () => { pointerActive = 0; pointer.set(9, 9, 9); });
document.addEventListener('visibilitychange', () => {
  pageVisible = !document.hidden;
  if (!pageVisible && raf) { cancelAnimationFrame(raf); raf = 0; }
  else start();
});
const menu = document.querySelector('.menu-toggle');
const nav = document.querySelector('.nav-links');
menu.addEventListener('click', () => {
  const open = menu.getAttribute('aria-expanded') === 'true';
  menu.setAttribute('aria-expanded', String(!open));
  nav.classList.toggle('is-open', !open);
});
nav.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
  nav.classList.remove('is-open');
  menu.setAttribute('aria-expanded', 'false');
}));
const navLinks = [...nav.querySelectorAll('a')];
const sections = [...document.querySelectorAll('main section[id]')];
const sectionObserver = new IntersectionObserver(entries => entries.forEach(entry => {
  if (entry.isIntersecting) navLinks.forEach(a => a.classList.toggle('active', a.hash === '#' + entry.target.id));
}), { rootMargin: '-35% 0px -55% 0px' });
sections.forEach(section => sectionObserver.observe(section));
const revealObserver = new IntersectionObserver(entries => entries.forEach(entry => {
  if (entry.isIntersecting) { entry.target.classList.add('visible'); revealObserver.unobserve(entry.target); }
}), { threshold: .12 });
document.querySelectorAll('.service-list article,.services-intro,.contact-section h2,.email-link').forEach(el => {
  el.classList.add('reveal');
  revealObserver.observe(el);
});
buildScene();
readScroll();
start();
window.addEventListener('pagehide', () => {
  if (raf) cancelAnimationFrame(raf);
  resizeObserver?.disconnect();
  sectionObserver.disconnect();
  revealObserver.disconnect();
  points?.geometry?.dispose();
  material?.dispose();
  renderer?.dispose();
}, { once: true });
