import * as THREE from 'three';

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
const fieldNames = [...STEP_FIELDS.flat(), 'consent'];
const touchedFields = new Set();
const submittedFields = new Set();
let currentStep = 0;
let submitting = false;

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
const clock = new THREE.Clock();
const themeGroups = [];
const allMaterials = [];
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

function addThemeGroup() {
  const group = new THREE.Group();
  group.userData.baseOpacity = 1;
  scene.add(group);
  themeGroups.push(group);
  return group;
}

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
  group.userData.animate = (time) => {
    group.rotation.y = time * .075;
    group.rotation.x = Math.sin(time * .12) * .08;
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
  group.userData.animate = (time) => {
    group.rotation.y = Math.sin(time * .13) * .12;
    group.position.y = Math.sin(time * .3) * .16;
    torus.rotation.z = time * .035;
    boxes.rotation.y = time * .025;
  };
}

// Step 3 scene: a low-poly vertex-displaced ribbon with a soft blue-purple gradient.
{
  const group = addThemeGroup();
  const widthSegments = 58, heightSegments = 32;
  const geometry = new THREE.PlaneGeometry(19, 10, widthSegments, heightSegments);
  const positions = geometry.attributes.position;
  const colors = [];
  const firstColor = new THREE.Color('#178fff');
  const secondColor = new THREE.Color('#a35bff');
  const mixed = new THREE.Color();
  for (let index = 0; index < positions.count; index++) {
    const blend = THREE.MathUtils.clamp((positions.getX(index) / 19 + .5) * .72 + (positions.getY(index) / 10 + .5) * .28, 0, 1);
    mixed.copy(firstColor).lerp(secondColor, blend);
    colors.push(mixed.r, mixed.g, mixed.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: .28,
    side: THREE.DoubleSide,
    wireframe: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  material.userData.baseOpacity = .28;
  allMaterials.push(material);
  const ribbon = new THREE.Mesh(geometry, material);
  ribbon.position.set(0, -.3, -1.6);
  group.add(ribbon);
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
  const particles = addPointCloud(group, positions, '#83bdff', .065, .88);
  const particlePositions = particles.geometry.attributes.position;
  group.userData.animate = (time) => {
    const progress = (Math.sin(time * .45) + 1) / 2;
    const convergence = .22 + progress * .72;
    for (let index = 0; index < particlePositions.count; index++) {
      const offset = index * 3;
      particlePositions.array[offset] = starts[offset] * (1 - convergence);
      particlePositions.array[offset + 1] = starts[offset + 1] * (1 - convergence);
      particlePositions.array[offset + 2] = starts[offset + 2] * (1 - convergence);
    }
    particlePositions.needsUpdate = true;
    group.scale.setScalar(1 + Math.sin(time * 1.5) * .025);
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

function setBackgroundStep(step) {
  if (step === 4) successStartedAt = reduceMotion ? -10 : performance.now() / 1000;
  fromTheme = displayedTheme;
  targetTheme = step;
  themeStart = performance.now();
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
  if (reduceMotion) renderFrame(0, true);
}

function renderFrame(delta, staticFrame = false) {
  const elapsed = staticFrame ? 0 : clock.elapsedTime;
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
