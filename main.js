import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Paste a deployed Google Apps Script web app or Formspree endpoint here.
const SUBMIT_URL = 'https://example.com/submit';
const STORAGE_KEY = 'ms-community-registration-v1';
// Add new steps by extending these arrays and adding a matching panel in index.html.
const STEP_TITLES = ['Personal Details', 'Academic Profile', 'Event & Payment', 'Review & Submit'];
const STEP_DESCRIPTIONS = [
  'Let’s start with the details we’ll use to reach you.',
  'Tell us a little about what you’re studying and building.',
  'A few details to help us get you event-ready.',
  'Make sure everything looks right before you send it.'
];
const STEP_FIELDS = [
  ['fullName', 'registrationNumber', 'email', 'contactNumber'],
  ['department', 'semester', 'skillLevel'],
  ['bringingLaptop', 'paymentScreenshotUrl', 'transactionId', 'paymentStatus']
];
const FIELD_LABELS = {
  fullName: 'Full Name',
  registrationNumber: 'Registration Number',
  email: 'Email Address',
  contactNumber: 'Contact Number',
  department: 'Department',
  semester: 'Semester',
  skillLevel: 'Skill Level',
  bringingLaptop: 'Bringing a Laptop',
  paymentScreenshotUrl: 'Payment Screenshot URL',
  transactionId: 'Transaction ID',
  paymentStatus: 'Payment Status'
};
const STEP_GROUPS = [
  { title: STEP_TITLES[0], fields: STEP_FIELDS[0], step: 0 },
  { title: STEP_TITLES[1], fields: STEP_FIELDS[1], step: 1 },
  { title: STEP_TITLES[2], fields: STEP_FIELDS[2], step: 2 }
];

const form = document.querySelector('#registration-form');
const panels = [...document.querySelectorAll('.step-panel')];
const title = document.querySelector('#step-title');
const description = document.querySelector('#step-description');
const stepCount = document.querySelector('#step-count');
const progress = document.querySelector('.progress-track');
const progressFill = document.querySelector('#progress-fill');
const nextButton = document.querySelector('#next-button');
const backButton = document.querySelector('#back-button');
const submitButton = document.querySelector('#submit-button');
const announcement = document.querySelector('#step-announcement');
const reviewGroups = document.querySelector('#review-groups');
const submissionError = document.querySelector('#submission-error');
const successPanel = document.querySelector('#success-panel');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const themeToggle = document.querySelector('#theme-toggle');
const fieldNames = [...STEP_FIELDS.flat(), 'consent'];
const touchedFields = new Set();
const submittedFields = new Set();
let currentStep = 0;
let submitting = false;
let isDay = false;
let dayMix = 0;
let targetDay = 0;

const emptyValues = () => Object.fromEntries(fieldNames.map((name) => [name, '']));
const values = emptyValues();

function readSavedValues() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return;
    for (const name of fieldNames) {
      const value = saved[name];
      if (typeof value === 'string') values[name] = value;
      else if (typeof value === 'boolean' && name === 'consent') values[name] = String(value);
    }
  } catch (error) {
    console.warn('Saved registration data could not be restored.', error);
  }
}

function restoreForm() {
  for (const name of fieldNames) {
    const controls = [...form.querySelectorAll(`[name="${name}"]`)];
    if (controls[0]?.type === 'radio') {
      controls.forEach((control) => { control.checked = control.value === values[name]; });
    } else if (controls[0]?.type === 'checkbox') {
      controls[0].checked = values[name] === 'true';
    } else if (controls[0]) {
      controls[0].value = values[name];
    }
  }
}

function saveForm() {
  for (const name of STEP_FIELDS.flat()) {
    const controls = [...form.querySelectorAll(`[name="${name}"]`)];
    if (controls[0]?.type === 'radio') {
      values[name] = controls.find((control) => control.checked)?.value || '';
    } else if (controls[0]) {
      values[name] = controls[0].value;
    }
  }
  values.consent = String(document.querySelector('#consent').checked);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(values));
  } catch (error) {
    console.warn('Registration progress could not be saved in this browser.', error);
  }
}

function fieldMessage(name) {
  const value = (values[name] || '').trim();
  switch (name) {
    case 'fullName':
      return value.length < 3 ? 'Enter your full name (at least 3 characters).' : '';
    case 'registrationNumber':
      return /^[A-Z0-9]{10,15}$/.test(value) ? '' : 'Use 10–15 uppercase letters and numbers.';
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) ? '' : 'Enter a valid email address.';
    case 'contactNumber':
      return /^\d{10}$/.test(value) ? '' : 'Enter a 10-digit contact number.';
    case 'department':
      return ['CSE', 'IT', 'ECE', 'EEE', 'Mechanical', 'Civil', 'Other'].includes(value) ? '' : 'Choose your department.';
    case 'semester':
      return /^[1-8]$/.test(value) ? '' : 'Choose your semester.';
    case 'skillLevel':
      return ['Beginner', 'Intermediate', 'Advanced'].includes(value) ? '' : 'Choose your skill level.';
    case 'bringingLaptop':
      return ['Yes', 'No'].includes(value) ? '' : 'Choose whether you are bringing a laptop.';
    case 'paymentScreenshotUrl': {
      if (!/^https?:\/\//i.test(value)) return 'Enter a link beginning with http or https.';
      try {
        const url = new URL(value);
        return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname) ? '' : 'Enter a valid http or https link.';
      } catch {
        return 'Enter a valid http or https link.';
      }
    }
    case 'transactionId':
      return value ? '' : 'Enter your transaction ID.';
    case 'paymentStatus':
      return ['Paid', 'Pending'].includes(value) ? '' : 'Choose your payment status.';
    case 'consent':
      return values.consent === 'true' ? '' : 'Consent is required to continue.';
    default:
      return '';
  }
}

function controlsFor(name) {
  return [...form.querySelectorAll(`[name="${name}"]`)];
}

function showFieldError(name, force = false) {
  if (!force && !touchedFields.has(name) && !submittedFields.has(name)) return;
  const error = fieldMessage(name);
  const errorElement = document.querySelector(`#${name}-error`);
  const controls = controlsFor(name);
  controls.forEach((control) => control.setAttribute('aria-invalid', String(Boolean(error))));
  if (errorElement) errorElement.textContent = error;
}

function isStepValid(step) {
  const names = step === 3 ? ['consent'] : STEP_FIELDS[step];
  return names.every((name) => fieldMessage(name) === '');
}

function refreshValidity() {
  if (currentStep < 3) {
    nextButton.disabled = !isStepValid(currentStep);
  } else {
    submitButton.disabled = !isStepValid(3) || submitting;
  }
}

function validateStep(step) {
  const names = step === 3 ? ['consent'] : STEP_FIELDS[step];
  names.forEach((name) => {
    submittedFields.add(name);
    showFieldError(name, true);
  });
  refreshValidity();
  return isStepValid(step);
}

function getDisplayValue(name) {
  if (name === 'contactNumber' && values[name]) return `+91 ${values[name]}`;
  if (name === 'paymentScreenshotUrl') return values[name];
  return values[name] || '—';
}

function renderReview() {
  reviewGroups.replaceChildren();
  STEP_GROUPS.forEach((group) => {
    const section = document.createElement('section');
    section.className = 'review-group';
    const heading = document.createElement('div');
    heading.className = 'review-heading';
    const headingText = document.createElement('h2');
    headingText.textContent = group.title;
    const edit = document.createElement('button');
    edit.className = 'edit-link';
    edit.type = 'button';
    edit.textContent = 'Edit';
    edit.setAttribute('aria-label', `Edit ${group.title}`);
    edit.addEventListener('click', () => goToStep(group.step));
    heading.append(headingText, edit);
    const list = document.createElement('dl');
    list.className = 'review-list';
    group.fields.forEach((name) => {
      const entry = document.createElement('div');
      entry.className = 'review-entry';
      const label = document.createElement('dt');
      label.textContent = FIELD_LABELS[name];
      const answer = document.createElement('dd');
      answer.textContent = getDisplayValue(name);
      entry.append(label, answer);
      list.append(entry);
    });
    section.append(heading, list);
    reviewGroups.append(section);
  });
}

function focusFirstControl(step) {
  const panel = panels[step];
  const control = panel.querySelector('input:not([type="radio"]), select, input[type="radio"]');
  if (control) {
    if (control.type === 'radio') {
      const checked = panel.querySelector(`input[name="${control.name}"]:checked`);
      (checked || control).focus({ preventScroll: true });
    } else {
      control.focus({ preventScroll: true });
    }
  }
}

function updateStepUI() {
  panels.forEach((panel, index) => {
    panel.hidden = index !== currentStep;
    panel.setAttribute('aria-hidden', String(index !== currentStep));
  });
  title.textContent = STEP_TITLES[currentStep];
  description.textContent = STEP_DESCRIPTIONS[currentStep];
  title.classList.remove('is-entering');
  if (!reduceMotion) {
    requestAnimationFrame(() => title.classList.add('is-entering'));
  }
  stepCount.textContent = `Step ${currentStep + 1} of 4`;
  progress.setAttribute('aria-valuenow', String(currentStep + 1));
  progressFill.style.width = `${((currentStep + 1) / 4) * 100}%`;
  backButton.hidden = currentStep === 0;
  nextButton.hidden = currentStep === 3;
  submitButton.hidden = currentStep !== 3;
  announcement.textContent = `${STEP_TITLES[currentStep]}, step ${currentStep + 1} of 4.`;
  if (currentStep === 3) renderReview();
  refreshValidity();
  setBackgroundStep(currentStep);
  focusFirstControl(currentStep);
}

function goToStep(step) {
  if (step < 0 || step > 3 || step === currentStep) return;
  currentStep = step;
  submissionError.hidden = true;
  updateStepUI();
}

function getHighestReachableStep() {
  let step = 0;
  while (step < 3 && isStepValid(step)) step++;
  return step;
}

function handleFieldUpdate(event) {
  const name = event.target.name;
  if (!fieldNames.includes(name)) return;
  if (name === 'registrationNumber') event.target.value = event.target.value.toUpperCase();
  saveForm();
  submissionError.hidden = true;
  if (touchedFields.has(name) || submittedFields.has(name)) showFieldError(name, true);
  if (currentStep === 3 && name !== 'consent') renderReview();
  refreshValidity();
}

form.addEventListener('input', handleFieldUpdate);
form.addEventListener('change', handleFieldUpdate);
form.addEventListener('focusout', (event) => {
  const { name } = event.target;
  if (!fieldNames.includes(name)) return;
  touchedFields.add(name);
  showFieldError(name, true);
  refreshValidity();
});

nextButton.addEventListener('click', () => {
  if (validateStep(currentStep)) goToStep(currentStep + 1);
});
backButton.addEventListener('click', () => goToStep(currentStep - 1));

form.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.target.matches('button')) return;
  event.preventDefault();
  if (currentStep < 3) {
    if (validateStep(currentStep)) goToStep(currentStep + 1);
  } else if (validateStep(3)) {
    form.requestSubmit();
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submitting || !validateStep(3)) return;
  submitting = true;
  submissionError.hidden = true;
  submitButton.disabled = true;
  submitButton.setAttribute('aria-busy', 'true');
  submitButton.querySelector('.submit-label').textContent = 'Submitting…';
  try {
    const response = await fetch(SUBMIT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...values,
        consent: values.consent === 'true',
        event: 'Microsoft Student Community',
        submittedAt: new Date().toISOString()
      })
    });
    if (!response.ok) throw new Error(`The registration service returned ${response.status}.`);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      console.warn('Submitted registration data could not be cleared from this browser.', error);
    }
    form.hidden = true;
    document.querySelector('.card-topline').hidden = true;
    progress.hidden = true;
    title.hidden = true;
    description.hidden = true;
    successPanel.hidden = false;
    setBackgroundStep(4);
    focusSuccessHeading();
  } catch (error) {
    console.error('Registration submission failed.', error);
    submissionError.textContent = 'We couldn’t submit your registration. Check your connection and try again.';
    submissionError.hidden = false;
  } finally {
    submitting = false;
    submitButton.removeAttribute('aria-busy');
    submitButton.querySelector('.submit-label').textContent = 'Submit registration';
    refreshValidity();
  }
});

function focusSuccessHeading() {
  const heading = successPanel.querySelector('h2');
  heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
}

readSavedValues();
restoreForm();
currentStep = getHighestReachableStep();

// Three.js scenes: all step themes share one renderer and crossfade by step index.
const canvas = document.querySelector('#background');
const renderer = new THREE.WebGLRenderer({
  canvas,
  alpha: true,
  antialias: false,
  powerPreference: 'low-power'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x070b18, 0);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 80);
camera.position.set(0, 0, 12);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const nightSkyTop = new THREE.Color('#04081a');
const daySkyTop = new THREE.Color('#a9cff6');
const nightSkyBottom = new THREE.Color('#0c1738');
const daySkyBottom = new THREE.Color('#f3f9ff');
const nightBackground = new THREE.Color('#050a18');
const dayBackground = new THREE.Color('#e6f1fd');
const nightMoon = new THREE.Color('#bcd6ff');
const daySun = new THREE.Color('#ffb020');
const skyMaterial = new THREE.ShaderMaterial({
  uniforms: {
    top: { value: nightSkyTop.clone() },
    bottom: { value: nightSkyBottom.clone() }
  },
  vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec2 vUv; void main(){gl_FragColor=vec4(mix(bottom,top,smoothstep(0.0,1.0,vUv.y)),1.0);}',
  depthWrite: false,
  depthTest: false
});
const sky = new THREE.Mesh(new THREE.PlaneGeometry(90, 58), skyMaterial);
sky.position.z = -42;
sky.renderOrder = -10;
scene.add(sky);

const celestialMaterial = new THREE.ShaderMaterial({
  uniforms: { tint: { value: nightMoon.clone() } },
  vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `uniform vec3 tint; varying vec2 vUv; void main(){
    vec2 p=vUv-.5; float d=length(p)*2.0; float core=smoothstep(.2,.16,d);
    float glow=exp(-d*3.4)*.85; float a=clamp(core+glow*(1.0-core),0.0,1.0)*(1.0-smoothstep(.85,1.0,d));
    gl_FragColor=vec4(mix(tint,vec3(1.0),core*.55),a);
  }`,
  transparent: true,
  depthWrite: false,
  depthTest: false,
  blending: THREE.AdditiveBlending
});
const celestial = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), celestialMaterial);
celestial.position.set(-5.4, 3.8, -20);
celestial.renderOrder = -9;
scene.add(celestial);

scene.add(new THREE.AmbientLight(0xffffff, .7));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
keyLight.position.set(3, 5, 6);
scene.add(keyLight);
const blueLight = new THREE.PointLight('#00a4ef', 36, 30);
blueLight.position.set(-4, -2, 5);
scene.add(blueLight);
const goldLight = new THREE.PointLight('#ffb900', 20, 30);
goldLight.position.set(5, 3, 3);
scene.add(goldLight);

const clock = new THREE.Clock();
const themeGroups = [];
const allMaterials = [];
const pointer = new THREE.Vector2();
let targetTheme = currentStep;
let fromTheme = currentStep;
let themeStart = performance.now();
let displayedTheme = currentStep;
let animationFrame = 0;
let previousFrame = 0;
let disposed = false;
let successStartedAt = 0;

function addPointCloud(group, positions, color, size, opacity = 1) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color,
    size,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  material.userData.baseOpacity = opacity;
  allMaterials.push(material);
  const points = new THREE.Points(geometry, material);
  group.add(points);
  return points;
}

function addLineSegments(group, positions, color, opacity = 1) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  material.userData.baseOpacity = opacity;
  allMaterials.push(material);
  const lines = new THREE.LineSegments(geometry, material);
  group.add(lines);
  return lines;
}

function trackSceneMaterial(material, opacity = 1) {
  material.transparent = true;
  material.opacity = opacity;
  material.depthWrite = false;
  material.userData.baseOpacity = opacity;
  allMaterials.push(material);
  return material;
}

function addThemeGroup() {
  const group = new THREE.Group();
  group.userData.baseOpacity = 1;
  scene.add(group);
  themeGroups.push(group);
  return group;
}

const waveVertexShader = `
  uniform float time; uniform float flip; uniform float pixelRatio; attribute float randomSize;
  varying float height; varying float depth;
  void main(){
    vec3 p=position;
    float w=sin(p.x*.28+time*.55)*.7+sin(p.z*.42+time*.42)*.6+sin(p.x*.6+p.z*.35+time*.3)*.55;
    p.y=w*flip; height=w; vec4 mv=modelViewMatrix*vec4(p,1.0); depth=-mv.z;
    gl_PointSize=(2.0+randomSize*2.2)*pixelRatio*(24.0/max(depth,1.0));
    gl_Position=projectionMatrix*mv;
  }`;
const waveFragmentShader = `
  uniform vec3 firstColor; uniform vec3 secondColor; uniform float dayMix; uniform float alpha;
  varying float height; varying float depth;
  void main(){
    float d=length(gl_PointCoord-.5); if(d>.5) discard;
    float a=smoothstep(.5,.05,d); vec3 col=mix(firstColor,secondColor,smoothstep(-1.2,1.4,height));
    float fade=smoothstep(55.0,14.0,depth); col*=mix(.7+height*.25,.95,dayMix);
    gl_FragColor=vec4(col,a*fade*alpha);
  }`;
const wavePalettes = [
  { night: ['#00a4ef', '#8b5cf6'], day: ['#2f8bff', '#8b5cf6'] },
  { night: ['#7fba00', '#00a4ef'], day: ['#22a06b', '#0ea5e9'] },
  { night: ['#00a4ef', '#10b981'], day: ['#2b8cff', '#10b981'] },
  { night: ['#00a4ef', '#6366f1'], day: ['#3b82f6', '#6366f1'] }
];
let waveColorA = new THREE.Color(wavePalettes[currentStep].night[0]);
let waveColorB = new THREE.Color(wavePalettes[currentStep].night[1]);
let targetWaveColorA = waveColorA.clone();
let targetWaveColorB = waveColorB.clone();
const waveMaterials = [];
const waveCountX = 110, waveCountZ = 54;
const wavePositions = new Float32Array(waveCountX * waveCountZ * 3);
const waveSizes = new Float32Array(waveCountX * waveCountZ);
for (let index = 0; index < waveCountX * waveCountZ; index++) {
  const x = Math.floor(index / waveCountZ);
  const z = index % waveCountZ;
  wavePositions[index * 3] = (x / (waveCountX - 1) - .5) * 70;
  wavePositions[index * 3 + 2] = 6 - (z / (waveCountZ - 1)) * 45;
  waveSizes[index] = Math.random();
}
const waveGeometry = new THREE.BufferGeometry();
waveGeometry.setAttribute('position', new THREE.BufferAttribute(wavePositions, 3));
waveGeometry.setAttribute('randomSize', new THREE.BufferAttribute(waveSizes, 1));
function addMlsaWave(flip, yOffset, opacity) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      flip: { value: flip },
      pixelRatio: { value: renderer.getPixelRatio() },
      firstColor: { value: waveColorA.clone() },
      secondColor: { value: waveColorB.clone() },
      dayMix: { value: 0 },
      alpha: { value: opacity }
    },
    vertexShader: waveVertexShader,
    fragmentShader: waveFragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const points = new THREE.Points(waveGeometry, material);
  points.position.y = yOffset;
  points.frustumCulled = false;
  scene.add(points);
  waveMaterials.push(material);
}
addMlsaWave(1, -3.4, .58);
addMlsaWave(-1, 3.8, .38);

const starPositions = new Float32Array(180 * 3);
for (let index = 0; index < 180; index++) {
  starPositions[index * 3] = (Math.random() - .5) * 27;
  starPositions[index * 3 + 1] = (Math.random() - .5) * 20;
  starPositions[index * 3 + 2] = -12 - Math.random() * 18;
}
const starGeometry = new THREE.BufferGeometry();
starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
const stars = new THREE.Points(
  starGeometry,
  new THREE.PointsMaterial({ color: '#9ad8ff', size: .05, transparent: true, opacity: .7, depthWrite: false, blending: THREE.AdditiveBlending })
);
scene.add(stars);

// Step 1 scene: a slowly rotating sphere of connected points.
{
  const group = addThemeGroup();
  const pointCount = 92;
  const radius = 3.25;
  const points = [];
  for (let index = 0; index < pointCount; index++) {
    const y = 1 - (index / (pointCount - 1)) * 2;
    const ringRadius = Math.sqrt(1 - y * y);
    const theta = Math.PI * (3 - Math.sqrt(5)) * index;
    points.push(new THREE.Vector3(Math.cos(theta) * ringRadius * radius, y * radius, Math.sin(theta) * ringRadius * radius));
  }
  const linePositions = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      if (points[i].distanceTo(points[j]) < 1.02) linePositions.push(...points[i].toArray(), ...points[j].toArray());
    }
  }
  addLineSegments(group, linePositions, '#55b9ff', .28);
  const pointPositions = points.flatMap((point) => point.toArray());
  addPointCloud(group, pointPositions, '#9bd8ff', .085, .9);
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.04, 24, 16),
    new THREE.MeshBasicMaterial({ color: '#338cff', wireframe: true, transparent: true, opacity: .055, depthWrite: false })
  );
  halo.material.userData.baseOpacity = .055;
  allMaterials.push(halo.material);
  group.add(halo);
  const homeVisual = new THREE.Group();
  group.add(homeVisual);
  const logo = new THREE.Group();
  homeVisual.add(logo);
  const tiles = [[-.62, .62], [.62, .62], [-.62, -.62], [.62, -.62]];
  const logoBlocks = tiles.map(([x, y], index) => {
    const material = trackSceneMaterial(new THREE.MeshPhysicalMaterial({
      color: ['#f25022', '#7fba00', '#00a4ef', '#ffb900'][index],
      emissive: ['#f25022', '#7fba00', '#00a4ef', '#ffb900'][index],
      emissiveIntensity: .12,
      roughness: .28,
      metalness: .15,
      clearcoat: 1
    }), .9);
    const block = new THREE.Mesh(new RoundedBoxGeometry(1.05, 1.05, 1.05, 4, .12), material);
    block.position.set(x, y, 0);
    logo.add(block);
    return block;
  });
  const logoRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.15, .018, 8, 96),
    trackSceneMaterial(new THREE.MeshBasicMaterial({ color: '#ffffff' }), .38)
  );
  logo.add(logoRing);
  const knot = new THREE.Mesh(
    new THREE.TorusKnotGeometry(.62, .16, 96, 12),
    trackSceneMaterial(new THREE.MeshStandardMaterial({ color: '#00a4ef', metalness: .65, roughness: .22, emissive: '#005a9e', emissiveIntensity: .55 }), .88)
  );
  knot.position.set(-2.2, -2.2, -1.3);
  homeVisual.add(knot);
  const ico = new THREE.Mesh(
    new THREE.IcosahedronGeometry(.92, 2),
    trackSceneMaterial(new THREE.MeshStandardMaterial({ color: '#8b5cf6', metalness: .3, roughness: .22, emissive: '#4c1d95', emissiveIntensity: .48 }), .88)
  );
  ico.position.set(2.3, -1.7, -1.6);
  homeVisual.add(ico);
  const octa = new THREE.Mesh(
    new THREE.OctahedronGeometry(.9),
    trackSceneMaterial(new THREE.MeshBasicMaterial({ color: '#7fba00', wireframe: true }), .72)
  );
  octa.position.set(-2.2, 1.9, -1.2);
  homeVisual.add(octa);
  group.userData.animate = (time) => {
    group.rotation.y = time * .075;
    group.rotation.x = Math.sin(time * .12) * .08;
    homeVisual.position.set(camera.aspect < .72 ? -1.55 : 4.7, 1.2, -2.1);
    homeVisual.scale.setScalar(camera.aspect < .72 ? .48 : .68);
    logo.rotation.y = Math.sin(time * .4) * .35;
    logo.rotation.x = Math.sin(time * .3) * .1;
    logoRing.rotation.z = time * .2;
    logoRing.rotation.x = time * .1;
    logoBlocks.forEach((block, index) => {
      const [x, y] = tiles[index];
      block.position.set(x + Math.sin(time * .6 + index) * .018, y + Math.sin(time * 1.2 + index) * .08, Math.sin(time + index * 1.7) * .15);
      block.rotation.set(Math.sin(time * .7 + index) * .08, Math.cos(time * .6 + index) * .08, 0);
    });
    knot.rotation.set(time * .2, time * .35, time * .18);
    ico.rotation.set(time * .17, time * .24, 0);
    octa.rotation.y = time * .22;
  };
}

// Step 2 scene: drifting instanced wireframe boxes and torus geometry.
{
  const group = addThemeGroup();
  const geometry = new THREE.BoxGeometry(.52, .52, .52);
  const material = new THREE.MeshBasicMaterial({ color: '#937bff', wireframe: true, transparent: true, opacity: .42, depthWrite: false });
  material.userData.baseOpacity = .42;
  allMaterials.push(material);
  const boxes = new THREE.InstancedMesh(geometry, material, 56);
  const dummy = new THREE.Object3D();
  for (let index = 0; index < 56; index++) {
    const row = Math.floor(index / 8), column = index % 8;
    dummy.position.set((column - 3.5) * 1.22, (row - 3) * 1.2, Math.sin(index * 2.2) * 1.3);
    dummy.rotation.set(index * .17, index * .29, index * .11);
    dummy.scale.setScalar(.68 + (index % 4) * .12);
    dummy.updateMatrix();
    boxes.setMatrixAt(index, dummy.matrix);
  }
  boxes.instanceMatrix.needsUpdate = true;
  group.add(boxes);
  const torusMaterial = new THREE.MeshBasicMaterial({ color: '#38c4ff', wireframe: true, transparent: true, opacity: .23, depthWrite: false });
  torusMaterial.userData.baseOpacity = .23;
  allMaterials.push(torusMaterial);
  const torus = new THREE.Mesh(new THREE.TorusGeometry(2.4, .012, 8, 64), torusMaterial);
  torus.rotation.x = Math.PI * .34;
  group.add(torus);
  const crystalField = new THREE.Group();
  group.add(crystalField);
  const crystals = [];
  for (let index = 0; index < 9; index++) {
    const radius = .48 + (index % 3) * .2;
    const crystal = new THREE.Mesh(
      index % 2 ? new THREE.OctahedronGeometry(radius) : new THREE.IcosahedronGeometry(radius, 1),
      trackSceneMaterial(new THREE.MeshPhysicalMaterial({
        color: ['#00a4ef', '#7fba00', '#f25022', '#ffb900'][index % 4],
        emissive: ['#00a4ef', '#7fba00', '#f25022', '#ffb900'][index % 4],
        emissiveIntensity: .2,
        metalness: .55,
        roughness: .18,
        clearcoat: 1,
        flatShading: true
      }), .9)
    );
    const x = ((index * .618) % 1 - .5) * 5.2;
    const y = ((index * .37) % 1 - .5) * 5.2;
    crystal.position.set(x, y, -1 - (index % 4) * .35);
    crystal.userData.homeY = y;
    crystalField.add(crystal);
    crystals.push(crystal);
  }

  const community = new THREE.Group();
  group.add(community);
  const globe = new THREE.Group();
  community.add(globe);
  const globeWire = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 24, 18),
    trackSceneMaterial(new THREE.MeshBasicMaterial({ color: '#4ade80', wireframe: true }), .2)
  );
  globe.add(globeWire);
  const globePositions = new Float32Array(420 * 3);
  for (let index = 0; index < 420; index++) {
    const phi = Math.acos(2 * Math.random() - 1);
    const theta = Math.random() * Math.PI * 2;
    globePositions.set([
      2.3 * Math.sin(phi) * Math.cos(theta),
      2.3 * Math.cos(phi),
      2.3 * Math.sin(phi) * Math.sin(theta)
    ], index * 3);
  }
  const globeGeometry = new THREE.BufferGeometry();
  globeGeometry.setAttribute('position', new THREE.BufferAttribute(globePositions, 3));
  globe.add(new THREE.Points(
    globeGeometry,
    trackSceneMaterial(new THREE.PointsMaterial({ color: '#b9f6ca', size: .06, blending: THREE.AdditiveBlending }), .9)
  ));
  const satelliteOrbits = [];
  for (let index = 0; index < 3; index++) {
    const orbit = new THREE.Group();
    orbit.rotation.set(index * 1.05, 0, index * .7);
    globe.add(orbit);
    const orbitRadius = 2.8 + index * .25;
    const orbitRing = new THREE.Mesh(
      new THREE.TorusGeometry(orbitRadius, .014, 8, 100),
      trackSceneMaterial(new THREE.MeshBasicMaterial({ color: ['#7fba00', '#00a4ef', '#ffb900'][index] }), .5)
    );
    orbit.add(orbitRing);
    const satellite = new THREE.Mesh(
      new THREE.SphereGeometry(.11, 12, 12),
      trackSceneMaterial(new THREE.MeshBasicMaterial({ color: ['#7fba00', '#00a4ef', '#ffb900'][index] }), .95)
    );
    satellite.position.x = orbitRadius;
    orbit.add(satellite);
    satelliteOrbits.push(orbit);
  }
  group.userData.animate = (time) => {
    group.rotation.y = Math.sin(time * .13) * .12;
    group.position.y = Math.sin(time * .3) * .16;
    torus.rotation.z = time * .035;
    boxes.rotation.y = time * .025;
    crystalField.position.set(camera.aspect < .72 ? 1.45 : 4.65, 0, -2.3);
    crystalField.scale.setScalar(camera.aspect < .72 ? .44 : .68);
    crystals.forEach((crystal, index) => {
      crystal.rotation.x = time * (.25 + (index % 3) * .1);
      crystal.rotation.y = time * (.2 + (index % 4) * .08);
      crystal.position.y = crystal.userData.homeY + Math.sin(time * (1 + (index % 3) * .4) + index) * .28;
    });
    community.position.set(camera.aspect < .72 ? -1.45 : -4.5, 0, -2.6);
    community.scale.setScalar(camera.aspect < .72 ? .46 : .68);
    globe.rotation.y = time * .15;
    globe.rotation.x = Math.sin(time * .2) * .08;
    satelliteOrbits.forEach((orbit, index) => {
      orbit.rotation.y += .005 + index * .002;
    });
  };
}

// Step 3 scene: a low-poly vertex-displaced ribbon with a soft blue-purple gradient.
{
  const group = addThemeGroup();
  const widthSegments = 48, heightSegments = 18;
  const geometry = new THREE.PlaneGeometry(22, 5.5, widthSegments, heightSegments);
  const positions = geometry.attributes.position;
  const colors = [];
  const firstColor = new THREE.Color('#178fff');
  const secondColor = new THREE.Color('#a35bff');
  const mixed = new THREE.Color();
  for (let index = 0; index < positions.count; index++) {
    const blend = THREE.MathUtils.clamp((positions.getX(index) / 22 + .5) * .72 + (positions.getY(index) / 5.5 + .5) * .28, 0, 1);
    mixed.copy(firstColor).lerp(secondColor, blend);
    colors.push(mixed.r, mixed.g, mixed.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: .16,
    side: THREE.DoubleSide,
    wireframe: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  material.userData.baseOpacity = .16;
  allMaterials.push(material);
  const ribbon = new THREE.Mesh(geometry, material);
  ribbon.position.set(0, -2, -1.6);
  group.add(ribbon);
  const tickets = new THREE.Group();
  group.add(tickets);
  const ticketColors = ['#f25022', '#7fba00', '#00a4ef', '#ffb900'];
  for (let index = 0; index < 9; index++) {
    const orbit = new THREE.Group();
    orbit.rotation.y = index / 9 * Math.PI * 2;
    tickets.add(orbit);
    const ticket = new THREE.Mesh(
      new RoundedBoxGeometry(1.05, 1.48, .055, 4, .11),
      trackSceneMaterial(new THREE.MeshPhysicalMaterial({
        color: ticketColors[index % ticketColors.length],
        emissive: ticketColors[index % ticketColors.length],
        emissiveIntensity: .28,
        metalness: .36,
        roughness: .32,
        clearcoat: 1
      }), .82)
    );
    ticket.position.set(0, Math.sin(index * 1.7) * .32, 3.2);
    orbit.add(ticket);
  }
  const basePositions = positions.array.slice();
  group.userData.animate = (time) => {
    for (let index = 0; index < positions.count; index++) {
      const x = basePositions[index * 3];
      const y = basePositions[index * 3 + 1];
      const wave = Math.sin(x * .62 + time * .55) * .36 + Math.cos(y * .77 - time * .38) * .23;
      positions.setZ(index, wave + Math.sin(x * .28 + y * .5 + time * .23) * .18);
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    group.rotation.z = Math.sin(time * .11) * .05;
    tickets.position.set(camera.aspect < .72 ? .25 : 4.2, .2, -3.1);
    tickets.scale.setScalar(camera.aspect < .72 ? .56 : .65);
    tickets.rotation.y = time * .24;
    tickets.rotation.x = Math.sin(time * .3) * .12;
  };
}

// Step 4 scene: particles converge into a softly pulsing central cluster.
{
  const group = addThemeGroup();
  const count = 320;
  const starts = [];
  const positions = [];
  for (let index = 0; index < count; index++) {
    const phi = Math.acos(2 * Math.random() - 1);
    const theta = Math.random() * Math.PI * 2;
    const distance = 4.3 + Math.random() * 3.5;
    starts.push(
      Math.sin(phi) * Math.cos(theta) * distance,
      Math.cos(phi) * distance,
      Math.sin(phi) * Math.sin(theta) * distance
    );
    positions.push(starts[index * 3], starts[index * 3 + 1], starts[index * 3 + 2]);
  }
  const particles = addPointCloud(group, positions, '#83bdff', .085, .88);
  const particlePositions = particles.geometry.attributes.position;
  const portal = new THREE.Group();
  group.add(portal);
  const portalCore = new THREE.Mesh(
    new THREE.IcosahedronGeometry(.72, 1),
    trackSceneMaterial(new THREE.MeshBasicMaterial({ color: '#8fd0ff', wireframe: true }), .88)
  );
  portal.add(portalCore);
  const portalRings = [1.45, 1.95, 2.45, 2.95, 3.45].map((radius, index) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, .018, 8, 100),
      trackSceneMaterial(new THREE.MeshBasicMaterial({ color: ['#f25022', '#7fba00', '#00a4ef', '#ffb900'][index % 4] }), .78)
    );
    portal.add(ring);
    return ring;
  });
  group.userData.animate = (time) => {
    const progress = (Math.sin(time * .45) + 1) / 2;
    const convergence = .3 + progress * .45;
    for (let index = 0; index < particlePositions.count; index++) {
      const offset = index * 3;
      particlePositions.array[offset] = starts[offset] * (1 - convergence);
      particlePositions.array[offset + 1] = starts[offset + 1] * (1 - convergence);
      particlePositions.array[offset + 2] = starts[offset + 2] * (1 - convergence);
    }
    particlePositions.needsUpdate = true;
    group.scale.setScalar(1 + Math.sin(time * 1.5) * .025);
    portal.position.set(camera.aspect < .72 ? 0 : 4.6, 0, -3.2);
    portal.scale.setScalar(camera.aspect < .72 ? .66 : .7);
    portal.rotation.y = Math.sin(time * .4) * .28 + pointer.x * .16;
    portal.rotation.x = Math.sin(time * .3) * .18 + pointer.y * .12;
    portalCore.rotation.set(time * .18, time * .24, 0);
    portalRings.forEach((ring, index) => {
      ring.rotation.x = time * (.15 + index * .07);
      ring.rotation.y = time * (.1 + index * .05);
    });
  };
}

// Success scene: a brief particle burst settles beneath the HTML checkmark.
{
  const group = addThemeGroup();
  const count = 240;
  const directions = [];
  const positions = [];
  for (let index = 0; index < count; index++) {
    const phi = Math.acos(2 * Math.random() - 1);
    const theta = Math.random() * Math.PI * 2;
    const distance = .2 + Math.random() * 3.5;
    directions.push(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta), distance);
    positions.push(0, 0, 0);
  }
  const particles = addPointCloud(group, positions, '#72e2bf', .075, .95);
  const particlePositions = particles.geometry.attributes.position;
  const checkGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-.5, -.03, .15),
    new THREE.Vector3(-.12, -.44, .15),
    new THREE.Vector3(.58, .38, .15)
  ]);
  const checkMaterial = new THREE.LineBasicMaterial({ color: '#b8ffe6', transparent: true, opacity: 0, linewidth: 2, depthWrite: false });
  checkMaterial.userData.baseOpacity = 1;
  allMaterials.push(checkMaterial);
  const check = new THREE.Line(checkGeometry, checkMaterial);
  check.scale.setScalar(1.35);
  group.add(check);
  group.userData.animate = (time) => {
    const progress = reduceMotion ? 1 : THREE.MathUtils.clamp((performance.now() / 1000 - successStartedAt) / 1.5, 0, 1);
    const burst = 3.2 * (1 - Math.exp(-progress * 5));
    for (let index = 0; index < particlePositions.count; index++) {
      const offset = index * 3;
      const distance = directions[index * 4 + 3] * burst;
      particlePositions.array[offset] = directions[index * 4] * distance;
      particlePositions.array[offset + 1] = directions[index * 4 + 1] * distance;
      particlePositions.array[offset + 2] = directions[index * 4 + 2] * distance;
    }
    particlePositions.needsUpdate = true;
    particles.material.opacity = .95 * (1 - progress * .78) * group.userData.themeOpacity;
    checkMaterial.opacity = Math.min(1, progress * 2) * group.userData.themeOpacity;
    group.scale.setScalar(1 + Math.sin(time * 2) * .018);
  };
}

allMaterials.push(...themeGroups.flatMap((group) => {
  const materials = [];
  group.traverse((object) => {
    if (object.material && !materials.includes(object.material)) materials.push(object.material);
  });
  return materials;
}));
const uniqueMaterials = [...new Set(allMaterials)];

function setThemeOpacity(position) {
  displayedTheme = position;
  const lower = Math.floor(position);
  const blend = position - lower;
  const weights = new Map();
  weights.set(lower, 1 - blend);
  if (blend > 0) weights.set(lower + 1, blend);
  themeGroups.forEach((group, index) => {
    const opacity = weights.get(index) || 0;
    group.userData.themeOpacity = opacity;
    group.visible = opacity > .002;
    group.traverse((object) => {
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          material.opacity = (material.userData.baseOpacity ?? 1) * opacity;
        });
      }
    });
  });
}

function setWavePalette(step) {
  const palette = wavePalettes[Math.min(step, wavePalettes.length - 1)];
  const selected = isDay ? palette.day : palette.night;
  targetWaveColorA.set(selected[0]);
  targetWaveColorB.set(selected[1]);
}

function toggleLightMode() {
  isDay = !isDay;
  targetDay = Number(isDay);
  document.body.classList.toggle('day', isDay);
  themeToggle.textContent = isDay ? '☾ Dark mode' : '☼ Light mode';
  themeToggle.setAttribute('aria-label', `Switch to ${isDay ? 'dark' : 'light'} mode`);
  themeToggle.setAttribute('aria-pressed', String(isDay));
  celestial.material.blending = isDay ? THREE.NormalBlending : THREE.AdditiveBlending;
  setWavePalette(targetTheme);
  if (reduceMotion) {
    dayMix = targetDay;
    renderFrame(0, true);
  }
}

themeToggle.addEventListener('click', toggleLightMode);

function setBackgroundStep(step) {
  if (step === 4) successStartedAt = reduceMotion ? -10 : performance.now() / 1000;
  fromTheme = displayedTheme;
  targetTheme = step;
  themeStart = performance.now();
  setWavePalette(step);
  if (reduceMotion) {
    setThemeOpacity(targetTheme);
    if (step === 4) themeGroups[4].userData.animate?.(clock.elapsedTime);
    renderFrame(0, true);
  }
}

function resize() {
  if (disposed) return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  waveMaterials.forEach((material) => { material.uniforms.pixelRatio.value = renderer.getPixelRatio(); });
  if (reduceMotion) renderFrame(0, true);
}

function renderFrame(delta, staticFrame = false) {
  const elapsed = staticFrame ? 0 : clock.elapsedTime;
  dayMix = staticFrame ? targetDay : THREE.MathUtils.damp(dayMix, targetDay, 3.5, delta);
  sky.position.set(camera.position.x, camera.position.y, -42);
  skyMaterial.uniforms.top.value.copy(nightSkyTop).lerp(daySkyTop, dayMix);
  skyMaterial.uniforms.bottom.value.copy(nightSkyBottom).lerp(daySkyBottom, dayMix);
  celestial.position.set(camera.position.x - camera.aspect * 4.7, camera.position.y + 3.6, -20);
  celestial.scale.setScalar(.72 + dayMix * .48);
  celestialMaterial.uniforms.tint.value.copy(nightMoon).lerp(daySun, dayMix);
  keyLight.intensity = THREE.MathUtils.lerp(2.2, 2.8, dayMix);
  blueLight.intensity = THREE.MathUtils.lerp(36, 18, dayMix);
  goldLight.intensity = THREE.MathUtils.lerp(20, 10, dayMix);
  camera.position.x = THREE.MathUtils.damp(camera.position.x, pointer.x * .34, 2, delta);
  camera.position.y = THREE.MathUtils.damp(camera.position.y, pointer.y * .2, 2, delta);
  camera.lookAt(camera.position.x * .15, camera.position.y * .15, 0);
  waveColorA.lerp(targetWaveColorA, staticFrame ? 1 : Math.min(1, delta * 2));
  waveColorB.lerp(targetWaveColorB, staticFrame ? 1 : Math.min(1, delta * 2));
  waveMaterials.forEach((material) => {
    material.uniforms.time.value = elapsed;
    material.uniforms.firstColor.value.copy(waveColorA);
    material.uniforms.secondColor.value.copy(waveColorB);
    material.uniforms.dayMix.value = dayMix;
    material.uniforms.alpha.value = .58 - dayMix * .18;
    material.blending = isDay ? THREE.NormalBlending : THREE.AdditiveBlending;
  });
  stars.rotation.y = elapsed * .012;
  stars.material.color.copy(new THREE.Color('#9ad8ff')).lerp(new THREE.Color('#607f9e'), dayMix);
  if (!staticFrame) {
    const progress = THREE.MathUtils.clamp((performance.now() - themeStart) / 800, 0, 1);
    const eased = progress * progress * (3 - 2 * progress);
    setThemeOpacity(fromTheme + (targetTheme - fromTheme) * eased);
  }
  themeGroups.forEach((group) => {
    if (group.visible) group.userData.animate?.(elapsed);
  });
  renderer.render(scene, camera);
}

function animate(timestamp) {
  if (disposed || document.hidden) return;
  animationFrame = requestAnimationFrame(animate);
  const delta = previousFrame ? Math.min((timestamp - previousFrame) / 1000, .05) : 0;
  previousFrame = timestamp;
  clock.getDelta();
  renderFrame(delta);
}

function startRenderLoop() {
  if (disposed || reduceMotion || document.hidden || animationFrame) return;
  previousFrame = 0;
  clock.start();
  animationFrame = requestAnimationFrame(animate);
}

function stopRenderLoop() {
  if (animationFrame) cancelAnimationFrame(animationFrame);
  animationFrame = 0;
  previousFrame = 0;
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopRenderLoop();
  } else if (reduceMotion) {
    renderFrame(0, true);
  } else {
    startRenderLoop();
  }
});
window.addEventListener('resize', resize, { passive: true });
window.addEventListener('pointermove', (event) => {
  pointer.set((event.clientX / window.innerWidth - .5) * 2, (event.clientY / window.innerHeight - .5) * -2);
}, { passive: true });
window.addEventListener('pagehide', () => {
  if (disposed) return;
  disposed = true;
  stopRenderLoop();
  scene.traverse((object) => {
    object.geometry?.dispose();
    if (object.material) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    }
  });
  uniqueMaterials.forEach((material) => material.dispose());
  renderer.dispose();
}, { once: true });

updateStepUI();
setThemeOpacity(currentStep);
if (reduceMotion) renderFrame(0, true);
else startRenderLoop();
