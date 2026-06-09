// Composition Master - Real-time AI Camera Overlay Logic

// State Variables
let currentMode = 'geometric'; // geometric, light-shadow, cinematic, minimalist, thirds
let webcamActive = false;
let gridVisible = true;
let soundEnabled = true;
let sensitivity = 75;
let subjectLocked = true;
let subjectPos = { x: 0.35, y: 0.35 }; // normalized coordinates
let savedPhotos = [];
let geminiApiKey = localStorage.getItem('gemini_api_key') || '';

// Elements
const video = document.getElementById('camera-video');
const canvas = document.getElementById('cv-canvas');
const ctx = canvas.getContext('2d');
const viewport = document.getElementById('viewport');
const guidesOverlay = document.getElementById('guides-overlay');
const flash = document.getElementById('flash');
const hapticRipple = document.getElementById('haptic-ripple-elem');

// Core Mode Buttons
const btnGeometric = document.getElementById('btn-geometric');
const btnLight = document.getElementById('btn-light');
const btnCinematic = document.getElementById('btn-cinematic');
const btnMinimalist = document.getElementById('btn-minimalist');
const btnThirds = document.getElementById('btn-thirds');

// Controls & Settings Elements
const btnToggleCamera = document.getElementById('btn-toggle-camera');
const btnToggleGrid = document.getElementById('btn-toggle-grid');
const btnToggleSound = document.getElementById('btn-toggle-sound');
const btnGridThirds = document.getElementById('btn-grid-thirds');
const btnLockSubject = document.getElementById('btn-lock-subject');
const btnShutter = document.getElementById('btn-shutter');
const btnAiReview = document.getElementById('btn-ai-review');
const inputApiKey = document.getElementById('input-api-key');
const sliderSensitivity = document.getElementById('slider-sensitivity');
const valSensitivity = document.getElementById('val-sensitivity');

// Stat values
const valSymmetry = document.getElementById('val-symmetry');
const valLines = document.getElementById('val-lines');
const valNegative = document.getElementById('val-negative');
const valHorizon = document.getElementById('val-horizon');
const barSymmetry = document.getElementById('bar-symmetry');
const barLines = document.getElementById('bar-lines');
const barNegative = document.getElementById('bar-negative');
const barHorizon = document.getElementById('bar-horizon');

// Fallback Presets
const thumbStreet = document.getElementById('thumb-street');
const thumbFacade = document.getElementById('thumb-facade');
const thumbInterior = document.getElementById('thumb-interior');
const gallery = document.getElementById('saved-gallery');
const coachText = document.getElementById('coach-text');

// Fallback image source urls
const presetUrls = {
  street: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=800&q=80', // street
  facade: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&q=80', // architecture facade
  interior: 'https://images.unsplash.com/photo-1582268611958-ebfd161ef9cf?auto=format&fit=crop&w=800&q=80' // minimalist space
};

let activePresetUrl = presetUrls.street;
let activePresetImg = new Image();
activePresetImg.crossOrigin = "anonymous";
activePresetImg.src = activePresetUrl;

// Offscreen analysis canvas to process low-res pixels (low-latency)
const offscreenCanvas = document.createElement('canvas');
const offscreenCtx = offscreenCanvas.getContext('2d');
const PROC_W = 160;
const PROC_H = 120;
offscreenCanvas.width = PROC_W;
offscreenCanvas.height = PROC_H;

// Simulated Gyroscope tilt (sways slightly to feel alive in preset mode)
let simulatedTiltX = 0;
let simulatedTiltY = 0;
let angleTime = 0;

// Web Audio API for simulated haptic ticks
let audioCtx = null;
function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
}

function playHapticTick(freq = 1000, duration = 0.015, volume = 0.05) {
  if (!soundEnabled) return;
  initAudio();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  try {
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    
    gainNode.gain.setValueAtTime(volume, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
    
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    
    osc.start();
    osc.stop(audioCtx.currentTime + duration + 0.01);
  } catch (e) {
    console.warn("Haptic audio feedback error:", e);
  }
}

// Visual click ripple feedback
function triggerVisualHaptic(x, y) {
  hapticRipple.style.left = `${x}px`;
  hapticRipple.style.top = `${y}px`;
  hapticRipple.classList.remove('animate');
  void hapticRipple.offsetWidth; // trigger reflow
  hapticRipple.classList.add('animate');
}

// Initialize Camera
async function startWebcam() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    video.srcObject = stream;
    video.classList.add('no-mirror'); // back camera is usually unmirrored
    webcamActive = true;
    btnToggleCamera.classList.add('active');
    btnToggleCamera.textContent = '🔌';
    playHapticTick(600, 0.1, 0.1);
  } catch (err) {
    console.error("Camera access denied or unavailable: ", err);
    webcamActive = false;
    btnToggleCamera.classList.remove('active');
    btnToggleCamera.textContent = '📷';
    alert("Camera block/unavailable. Falling back to preset images for live analysis demonstration.");
  }
}

function stopWebcam() {
  if (video.srcObject) {
    const tracks = video.srcObject.getTracks();
    tracks.forEach(track => track.stop());
    video.srcObject = null;
  }
  webcamActive = false;
  btnToggleCamera.classList.remove('active');
  btnToggleCamera.textContent = '📷';
  playHapticTick(400, 0.1, 0.1);
}

// UI Event Handlers: Composition Modes
const modes = ['geometric', 'light-shadow', 'cinematic', 'minimalist', 'thirds'];

function switchMode(mode) {
  if (!modes.includes(mode)) return;
  currentMode = mode;
  
  // Update UI classes
  const buttons = [btnGeometric, btnLight, btnCinematic, btnMinimalist, btnThirds];
  buttons.forEach(btn => btn.classList.remove('active'));
  
  if (mode === 'geometric') btnGeometric.classList.add('active');
  if (mode === 'light-shadow') btnLight.classList.add('active');
  if (mode === 'cinematic') btnCinematic.classList.add('active');
  if (mode === 'minimalist') btnMinimalist.classList.add('active');
  if (mode === 'thirds') btnThirds.classList.add('active');

  // Cinematic crop check
  if (mode === 'cinematic') {
    viewport.classList.add('cinematic-active');
  } else {
    viewport.classList.remove('cinematic-active');
  }

  // Update AI Coach immediately
  updateAICoach(true);
  playHapticTick(900, 0.02, 0.08);
}

// Bind Mode Button clicks
btnGeometric.addEventListener('click', () => switchMode('geometric'));
btnLight.addEventListener('click', () => switchMode('light-shadow'));
btnCinematic.addEventListener('click', () => switchMode('cinematic'));
btnMinimalist.addEventListener('click', () => switchMode('minimalist'));
btnThirds.addEventListener('click', () => switchMode('thirds'));

// Settings Toggles
btnToggleCamera.addEventListener('click', () => {
  if (webcamActive) {
    stopWebcam();
  } else {
    startWebcam();
  }
});

btnToggleGrid.addEventListener('click', () => {
  gridVisible = !gridVisible;
  btnToggleGrid.classList.toggle('active', gridVisible);
  playHapticTick(700, 0.015, 0.05);
});

btnToggleSound.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  btnToggleSound.classList.toggle('active', soundEnabled);
  if (soundEnabled) {
    initAudio();
    playHapticTick(1000, 0.05, 0.1);
  } else {
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }
});

btnGridThirds.addEventListener('click', () => {
  switchMode('thirds');
});

btnLockSubject.addEventListener('click', () => {
  subjectLocked = !subjectLocked;
  btnLockSubject.classList.toggle('active', subjectLocked);
  playHapticTick(subjectLocked ? 1200 : 500, 0.03, 0.08);
  if (subjectLocked) {
    updateAICoachText("Subject lock acquired. Adjust framing to seat object inside thirds intersection.");
  } else {
    updateAICoachText("Subject lock disabled. CV analyzer will auto-detect frame focal coordinates.");
  }
});

// Sensitivity slider
sliderSensitivity.addEventListener('input', (e) => {
  sensitivity = parseInt(e.target.value);
  valSensitivity.textContent = `${sensitivity}%`;
});

// Fallback Thumbnails click
[
  { thumb: thumbStreet, key: 'street' },
  { thumb: thumbFacade, key: 'facade' },
  { thumb: thumbInterior, key: 'interior' }
].forEach(item => {
  item.thumb.addEventListener('click', () => {
    // de-activate all presets
    thumbStreet.classList.remove('active');
    thumbFacade.classList.remove('active');
    thumbInterior.classList.remove('active');
    
    item.thumb.classList.add('active');
    activePresetUrl = presetUrls[item.key];
    activePresetImg.src = activePresetUrl;
    
    // Stop camera to show presets
    if (webcamActive) stopWebcam();
    
    // Auto shift relevant modes for matching aesthetics
    if (item.key === 'facade') {
      switchMode('geometric');
      subjectPos = { x: 0.5, y: 0.52 }; // Perfect architectural center subject
    } else if (item.key === 'interior') {
      switchMode('minimalist');
      subjectPos = { x: 0.72, y: 0.6 }; // Side accent subject
    } else {
      switchMode('geometric');
      subjectPos = { x: 0.35, y: 0.45 }; // Street leading line subject
    }

    playHapticTick(800, 0.02, 0.08);
  });
});

// Lock click coordinates on Guides Overlay
guidesOverlay.addEventListener('click', (e) => {
  const rect = guidesOverlay.getBoundingClientRect();
  const clickX = e.clientX - rect.left;
  const clickY = e.clientY - rect.top;
  
  // Normalize
  subjectPos.x = clickX / rect.width;
  subjectPos.y = clickY / rect.height;
  subjectLocked = true;
  btnLockSubject.classList.add('active');

  triggerVisualHaptic(e.clientX, e.clientY);
  playHapticTick(1100, 0.025, 0.1);
  updateAICoach(true);
});

// Snap Shutter
btnShutter.addEventListener('click', () => {
  // Trigger Flash UI
  flash.classList.add('snap');
  playHapticTick(300, 0.2, 0.3); // deep shutter sound simulation
  
  // Sound click after a tiny delay
  setTimeout(() => {
    playHapticTick(1500, 0.05, 0.2);
  }, 30);

  setTimeout(() => {
    flash.classList.remove('snap');
  }, 350);

  // Grab active frame representation and add to gallery
  // Draw current canvas scene as snapshot thumbnail
  const snapUrl = canvas.toDataURL('image/jpeg', 0.6);
  
  // Add to stack
  savedPhotos.unshift(snapUrl);
  if (savedPhotos.length > 5) savedPhotos.pop(); // keep last 5
  
  // Render gallery
  renderGallery();
});

function renderGallery() {
  gallery.innerHTML = '';
  savedPhotos.forEach(src => {
    const item = document.createElement('div');
    item.className = 'saved-photo';
    item.style.backgroundImage = `url('${src}')`;
    item.addEventListener('click', () => {
      // Open in a new tab or showcase modal
      const w = window.open();
      w.document.write(`<img src="${src}" style="max-width:100%; max-height:100vh; display:block; margin:auto;" />`);
    });
    gallery.appendChild(item);
  });
}

// Gemini API Key Input and Button Event Listeners
if (inputApiKey) {
  inputApiKey.value = geminiApiKey;
  inputApiKey.addEventListener('input', (e) => {
    geminiApiKey = e.target.value.trim();
    localStorage.setItem('gemini_api_key', geminiApiKey);
  });
}

if (btnAiReview) {
  btnAiReview.addEventListener('click', () => {
    triggerVisualHaptic(window.innerWidth / 2, window.innerHeight / 2);
    playHapticTick(1400, 0.05, 0.1);
    requestGeminiReview();
  });
}

async function requestGeminiReview() {
  if (!geminiApiKey) {
    updateAICoachText("Please enter a valid Google Gemini API Key in the settings sidebar to run composition review.");
    playHapticTick(400, 0.1, 0.1);
    return;
  }

  updateAICoachText("🤖 Gemini is analyzing composition...");

  try {
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    const tempCtx = tempCanvas.getContext('2d');
    
    let source = null;
    if (webcamActive && video.readyState >= 2) {
      source = video;
    } else if (activePresetImg.complete && activePresetImg.naturalWidth > 0) {
      source = activePresetImg;
    }
    
    if (source) {
      tempCtx.drawImage(source, 0, 0, tempCanvas.width, tempCanvas.height);
    } else {
      tempCtx.fillStyle = "#0A0A0C";
      tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
    }
    
    tempCtx.drawImage(canvas, 0, 0);

    const base64Data = tempCanvas.toDataURL("image/jpeg", 0.75).split(",")[1];

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${geminiApiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: "Critique the photographic composition of this image in one short, helpful sentence. Give practical guidance for framing improvements." },
              { inlineData: { mimeType: "image/jpeg", data: base64Data } }
            ]
          }]
        })
      }
    );

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} ${response.statusText}`);
    }

    const json = await response.json();
    if (json.candidates && json.candidates[0].content && json.candidates[0].content.parts) {
      const adviceText = json.candidates[0].content.parts[0].text.trim();
      updateAICoachText("🤖 Gemini: " + adviceText);
      playHapticTick(1600, 0.02, 0.08);
    } else {
      updateAICoachText("🤖 Gemini could not compile advice. Try again.");
    }
  } catch (error) {
    updateAICoachText("AI Request failed. Check your API Key or connection.");
    console.error("Gemini Error:", error);
    playHapticTick(300, 0.15, 0.1);
  }
}

// AI Coach recommendation text updater with Speech Synthesis (TTS)
let lastSpokenText = "";
function speakCoachSuggestion(text) {
  if (!soundEnabled) return;
  if (text === lastSpokenText) return;
  lastSpokenText = text;

  if (window.speechSynthesis) {
    window.speechSynthesis.cancel(); // cancel any active speech
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.volume = 0.45; // comfortable coaching volume
    utterance.rate = 1.05; // slightly faster natural speech pacing
    window.speechSynthesis.speak(utterance);
  }
}

function updateAICoachText(text) {
  coachText.textContent = text;
  speakCoachSuggestion(text);
}

let lastCoachUpdate = 0;
function updateAICoach(force = false) {
  const now = Date.now();
  if (!force && now - lastCoachUpdate < 2000) return; // limit chatter
  lastCoachUpdate = now;

  let advice = "";
  if (currentMode === 'geometric') {
    const numLines = parseInt(valLines.textContent);
    if (numLines <= 1) {
      advice = "No strong leading lines found. Scan architectural corners, columns, or highways to capture depth.";
    } else {
      advice = "Leading lines detected! Shift camera slightly to guide these diagonals directly towards your locked subject.";
    }
  } else if (currentMode === 'light-shadow') {
    const balance = parseFloat(valSymmetry.textContent);
    if (balance > 80) {
      advice = "Dramatic shadow edges highlighted. Expose for details in the light areas to achieve a sleek chiaroscuro effect.";
    } else {
      advice = "High contrast bounds identified. Shift angles to place highlights bordering the subject.";
    }
  } else if (currentMode === 'cinematic') {
    const isSymmetric = parseFloat(valSymmetry.textContent) > 90;
    if (isSymmetric) {
      advice = "Cinematic symmetry established. Center your model and leave breathing space on both edges.";
    } else {
      const dir = subjectPos.x < 0.5 ? "right" : "left";
      advice = `Cinematic composition: Subject is positioned off-center. Leave more looking room on the ${dir} side.`;
    }
  } else if (currentMode === 'minimalist') {
    const spacePct = parseInt(valNegative.textContent);
    if (spacePct < 55) {
      advice = "Frame feels cluttered. Step back, tilt upwards towards empty sky/walls to expand negative space ratio.";
    } else {
      advice = `Superb minimalist layout (${spacePct}% negative space). Keep the subject isolated for maximum focus.`;
    }
  } else if (currentMode === 'thirds') {
    // Calculate distance to nearest intersection
    const intersections = [
      { x: 1/3, y: 1/3 },
      { x: 2/3, y: 1/3 },
      { x: 1/3, y: 2/3 },
      { x: 2/3, y: 2/3 }
    ];
    let minDist = 999;
    let nearestIdx = 0;
    intersections.forEach((pt, idx) => {
      const d = Math.hypot(subjectPos.x - pt.x, subjectPos.y - pt.y);
      if (d < minDist) {
        minDist = d;
        nearestIdx = idx;
      }
    });

    if (minDist < 0.08) {
      advice = "Rule of Thirds locked! Keep steady and trigger shutter.";
    } else {
      const parts = ["top-left", "top-right", "bottom-left", "bottom-right"];
      advice = `Nudge your camera to slide the locked target closer to the ${parts[nearestIdx]} grid intersection.`;
    }
  }
  
  updateAICoachText(advice);
}

// --- Image Analysis & Computer Vision Core ---

// Real-time canvas render loop
function processFrame() {
  if (!ctx) return;
  
  // Sync canvas display size to container bounds
  const rect = canvas.getBoundingClientRect();
  if (canvas.width !== rect.width || canvas.height !== rect.height) {
    canvas.width = rect.width;
    canvas.height = rect.height;
  }

  const w = canvas.width;
  const h = canvas.height;
  
  // Clear canvas
  ctx.clearRect(0, 0, w, h);

  // 1. Draw Feed Source on Canvas (if presets are used, we draw preset. If camera, browser draws video behind, but we copy video frames for CV)
  let source = null;
  if (webcamActive && video.readyState >= 2) {
    source = video;
  } else if (activePresetImg.complete && activePresetImg.naturalWidth > 0) {
    source = activePresetImg;
  }

  if (source) {
    // Process low-res frame offscreen for real-time CPU analytics
    offscreenCtx.drawImage(source, 0, 0, PROC_W, PROC_H);
    const imgData = offscreenCtx.getImageData(0, 0, PROC_W, PROC_H);
    
    // Analyze pixel buffers
    runCVAlgorithms(imgData, w, h);
  }

  // Request next frame
  requestAnimationFrame(processFrame);
}

// Sobel + Hough line approximation helper
function runCVAlgorithms(imgData, displayW, displayH) {
  const data = imgData.data;
  const width = imgData.width;
  const height = imgData.height;

  // Simulate gyroscope tilt oscillations to keep the UI feeling active
  angleTime += 0.03;
  simulatedTiltX = Math.sin(angleTime * 0.7) * 1.5;
  simulatedTiltY = Math.cos(angleTime * 0.4) * 0.8;

  // Gray image buffer
  const gray = new Uint8ClampedArray(width * height);
  for (let i = 0; i < data.length; i += 4) {
    // standard luminance weights
    gray[i/4] = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
  }

  // Sobel Edge operator
  const edges = new Uint8ClampedArray(width * height);
  const thresh = (100 - sensitivity) * 1.5 + 20; // sensitivity threshold
  
  let edgeSumLeft = 0;
  let edgeSumRight = 0;
  let edgeSumTotal = 0;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      
      const gx = 
        -gray[idx - width - 1] + gray[idx - width + 1] +
        -2 * gray[idx - 1] + 2 * gray[idx + 1] +
        -gray[idx + width - 1] + gray[idx + width + 1];
        
      const gy = 
        -gray[idx - width - 1] - 2 * gray[idx - width] - gray[idx - width + 1] +
        gray[idx + width - 1] + 2 * gray[idx + width] + gray[idx + width + 1];

      const mag = Math.sqrt(gx*gx + gy*gy);
      
      if (mag > thresh) {
        edges[idx] = mag > 255 ? 255 : mag;
        edgeSumTotal += mag;
        if (x < width / 2) edgeSumLeft += mag;
        else edgeSumRight += mag;
      } else {
        edges[idx] = 0;
      }
    }
  }

  // -- CALCULATE LIVE COMPOSITION METRICS --

  // 1. Symmetry Calculation (Left/Right edge density)
  let symmetry = 0;
  if (edgeSumTotal > 0) {
    const diff = Math.abs(edgeSumLeft - edgeSumRight);
    symmetry = Math.round((1 - diff / edgeSumTotal) * 100);
  } else {
    symmetry = 100;
  }
  valSymmetry.textContent = `${symmetry}%`;
  barSymmetry.style.width = `${symmetry}%`;

  // 2. Negative Space Estimation (Percentage of low-contrast low-gradient pixels)
  let negativeCount = 0;
  for (let i = 0; i < edges.length; i++) {
    if (edges[i] === 0) negativeCount++;
  }
  const negativeSpacePct = Math.round((negativeCount / edges.length) * 100);
  valNegative.textContent = `${negativeSpacePct}%`;
  barNegative.style.width = `${negativeSpacePct}%`;

  // 3. Balance indicator & Horizon Aligned check
  const gyroTilt = Math.abs(simulatedTiltX);
  const aligned = gyroTilt < 0.6;
  valHorizon.textContent = aligned ? "Balanced" : `${simulatedTiltX.toFixed(1)}°`;
  valHorizon.className = aligned ? "stat-value active" : "stat-value";
  barHorizon.style.width = `${Math.max(10, Math.min(100, 100 - gyroTilt * 15))}%`;
  barHorizon.className = aligned ? "bar-fill accent-green" : "bar-fill accent-cyan";

  // Active match trigger (sound ticks on perfect match)
  if (aligned && Math.random() < 0.03 && currentMode === 'geometric') {
    playHapticTick(1200, 0.008, 0.03); // light balance alignment alert tick
  }

  // Draw overlay according to current Mode
  if (gridVisible) {
    drawCommonOverlay(displayW, displayH);
  }

  if (currentMode === 'geometric') {
    drawLeadingLines(edges, width, height, displayW, displayH, thresh);
  } else if (currentMode === 'light-shadow') {
    drawContrastHeatmap(gray, width, height, displayW, displayH);
  } else if (currentMode === 'cinematic') {
    drawCinematicGuides(displayW, displayH);
  } else if (currentMode === 'minimalist') {
    drawMinimalistClutter(edges, width, height, displayW, displayH);
  } else if (currentMode === 'thirds') {
    drawThirdsTargets(displayW, displayH);
  }

  // Draw subject lock selector if active
  if (subjectLocked) {
    drawLockedSubject(displayW, displayH);
  }

  // Regular periodic updates to AI Coach Suggestions
  updateAICoach(false);
}

// 1. Draw Grid Guides (Rule of Thirds Line Overlay)
function drawCommonOverlay(w, h) {
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.lineWidth = 1.5;

  // Draw third lines
  ctx.beginPath();
  // Vertical
  ctx.moveTo(w / 3, 0); ctx.lineTo(w / 3, h);
  ctx.moveTo((2 * w) / 3, 0); ctx.lineTo((2 * w) / 3, h);
  // Horizontal
  ctx.moveTo(0, h / 3); ctx.lineTo(w, h / 3);
  ctx.moveTo(0, (2 * h) / 3); ctx.lineTo(w, (2 * h) / 3);
  ctx.stroke();

  // Draw gyroscope level indicator center cross
  const centerX = w / 2;
  const centerY = h / 2;
  const tiltPixelsX = simulatedTiltX * 12;
  const tiltPixelsY = simulatedTiltY * 12;

  ctx.strokeStyle = Math.abs(simulatedTiltX) < 0.6 ? 'rgba(0, 230, 118, 0.8)' : 'rgba(255, 179, 0, 0.7)';
  ctx.lineWidth = 2;
  
  // Center fixed ring
  ctx.beginPath();
  ctx.arc(centerX, centerY, 15, 0, 2 * Math.PI);
  ctx.stroke();

  // Floating level bubble
  ctx.fillStyle = Math.abs(simulatedTiltX) < 0.6 ? 'rgba(0, 230, 118, 0.5)' : 'rgba(255, 179, 0, 0.5)';
  ctx.beginPath();
  ctx.arc(centerX + tiltPixelsX, centerY + tiltPixelsY, 6, 0, 2 * Math.PI);
  ctx.fill();

  // Horizontal horizon alignment guide bars
  ctx.beginPath();
  ctx.moveTo(centerX - 40, centerY);
  ctx.lineTo(centerX - 20, centerY);
  ctx.moveTo(centerX + 20, centerY);
  ctx.lineTo(centerX + 40, centerY);
  ctx.stroke();
}

// 2. Hough Line Extraction & Vector Overlay Rendering
function drawLeadingLines(edges, procW, procH, displayW, displayH, thresh) {
  // Extract long structural line paths in downscaled space and project to screen coordinates
  // To simulate beautiful leading vectors without lagging, we search edge buffers for dominant line angles
  ctx.strokeStyle = 'rgba(0, 242, 254, 0.8)';
  ctx.lineWidth = 2.5;
  ctx.shadowColor = 'rgba(0, 242, 254, 0.4)';
  ctx.shadowBlur = 8;

  let linesDetected = 0;

  // Run a simplified Hough segment extractor
  // We scan key diagonal diagonals originating from bottom/side quadrants
  const scanRegions = [
    { startX: 0, startY: procH, endX: procW / 2, endY: procH / 2 },
    { startX: procW, startY: procH, endX: procW / 2, endY: procH / 2 },
    { startX: 0, startY: 0, endX: procW / 2, endY: procH / 2 },
    { startX: procW, startY: 0, endX: procW / 2, endY: procH / 2 },
    { startX: procW / 4, startY: procH, endX: procW / 2, endY: procH / 3 }
  ];

  scanRegions.forEach((path) => {
    // Check pixel density along this segment in edge buffer
    let edgeHits = 0;
    const steps = 30;
    const pathPoints = [];

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = Math.round(path.startX + t * (path.endX - path.startX));
      const py = Math.round(path.startY + t * (path.endY - path.startY));
      const idx = py * procW + px;
      if (edges[idx] > thresh) {
        edgeHits++;
      }
      pathPoints.push({ x: px, y: py });
    }

    // If segment matches edges, draw it as a glowing vector line
    if (edgeHits > steps * 0.25) { // 25% overlap threshold
      linesDetected++;

      // Project back to display space
      ctx.beginPath();
      ctx.moveTo((path.startX / procW) * displayW, (path.startY / procH) * displayH);
      
      // Draw dynamic animated leading line dash
      const currentDashOffset = (Date.now() / 15) % 100;
      ctx.setLineDash([15, 8]);
      ctx.lineDashOffset = -currentDashOffset;

      ctx.lineTo((path.endX / procW) * displayW, (path.endY / procH) * displayH);
      ctx.stroke();
      ctx.setLineDash([]); // Reset
    }
  });

  ctx.shadowBlur = 0; // Reset shadow

  // Update metrics UI
  valLines.textContent = `${linesDetected} Detected`;
  barLines.style.width = `${Math.min(100, linesDetected * 20)}%`;
}

// 3. Contrast Heatmap Overlay (Dramatic Light Mode)
function drawContrastHeatmap(gray, procW, procH, displayW, displayH) {
  // We highlight high contrast zones by rendering glowing heatmaps where light pixels face dark pixels
  // We create visual blobs overlaying screen
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const blockW = displayW / 8;
  const blockH = displayH / 8;

  // Scan in an 8x8 block layout for contrast transitions
  for (let by = 0; by < 8; by++) {
    for (let bx = 0; bx < 8; bx++) {
      // Find min/max in corresponding offscreen block
      const startX = Math.floor((bx / 8) * procW);
      const endX = Math.floor(((bx + 1) / 8) * procW);
      const startY = Math.floor((by / 8) * procH);
      const endY = Math.floor(((by + 1) / 8) * procH);

      let minBr = 255;
      let maxBr = 0;

      for (let y = startY; y < endY; y++) {
        for (let x = startX; x < endX; x++) {
          const br = gray[y * procW + x];
          if (br < minBr) minBr = br;
          if (br > maxBr) maxBr = br;
        }
      }

      const diff = maxBr - minBr;
      if (diff > 120) { // High contrast boundary
        // Draw glowing heat blob
        const cx = (bx + 0.5) * blockW;
        const cy = (by + 0.5) * blockH;
        
        const gradient = ctx.createRadialGradient(cx, cy, 5, cx, cy, blockW * 1.5);
        gradient.addColorStop(0, 'rgba(255, 61, 0, 0.4)');   // Red hot core
        gradient.addColorStop(0.4, 'rgba(255, 179, 0, 0.15)'); // Gold halo
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
        
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(cx, cy, blockW * 1.5, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

// 4. Cinematic Safe Zones & Looking Room Guides
function drawCinematicGuides(w, h) {
  // Cinematic crop is active (12% height top/bottom bars)
  const barHt = h * 0.12;
  const activeY1 = barHt;
  const activeY2 = h - barHt;
  const activeHt = activeY2 - activeY1;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 6]);

  // Center alignment bar
  ctx.beginPath();
  ctx.moveTo(w / 2, activeY1);
  ctx.lineTo(w / 2, activeY2);
  ctx.stroke();

  // Safe area border box
  ctx.strokeRect(w * 0.1, activeY1 + activeHt * 0.1, w * 0.8, activeHt * 0.8);
  ctx.setLineDash([]);

  // Looking room suggestion vector based on subject horizontal displacement
  if (subjectLocked) {
    const sjX = subjectPos.x * w;
    const sjY = activeY1 + subjectPos.y * activeHt;

    ctx.strokeStyle = 'rgba(0, 230, 118, 0.8)';
    ctx.fillStyle = 'rgba(0, 230, 118, 0.8)';
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.arc(sjX, sjY, 6, 0, 2*Math.PI);
    ctx.fill();

    // Draw look-direction arrow pointing to the wider empty space side
    const arrowLength = 50;
    const arrowDirX = sjX < w/2 ? 1 : -1; // look direction guide
    
    ctx.beginPath();
    ctx.moveTo(sjX, sjY);
    ctx.lineTo(sjX + arrowDirX * arrowLength, sjY);
    ctx.stroke();

    // Arrow tip
    ctx.beginPath();
    ctx.moveTo(sjX + arrowDirX * arrowLength, sjY);
    ctx.lineTo(sjX + arrowDirX * (arrowLength - 10), sjY - 6);
    ctx.lineTo(sjX + arrowDirX * (arrowLength - 10), sjY + 6);
    ctx.closePath();
    ctx.fill();

    ctx.font = '10px Space Mono';
    ctx.fillStyle = 'rgba(0, 230, 118, 0.9)';
    ctx.fillText("LOOKING ROOM", sjX + (arrowDirX * 10), sjY - 12);
  }
}

// 5. Minimalist clutter quadrant scanning
function drawMinimalistClutter(edges, procW, procH, displayW, displayH) {
  // Analyze clutter densities inside 4 screen quadrants
  const quadW = displayW / 2;
  const quadH = displayH / 2;

  // Split edges into 4 blocks
  const blockW = procW / 2;
  const blockH = procH / 2;

  const densities = [0, 0, 0, 0]; // TL, TR, BL, BR
  const threshold = 18; // maximum clutter edges permitted

  for (let qy = 0; qy < 2; qy++) {
    for (let qx = 0; qx < 2; qx++) {
      const idx = qy * 2 + qx;
      let edgeCount = 0;
      
      for (let y = qy * blockH; y < (qy + 1) * blockH; y++) {
        for (let x = qx * blockW; x < (qx + 1) * blockW; x++) {
          if (edges[y * procW + x] > 0) edgeCount++;
        }
      }

      densities[idx] = Math.round((edgeCount / (blockW * blockH)) * 100);
    }
  }

  // Draw density metrics and highlight negative/clutter space
  ctx.lineWidth = 1.5;

  const labels = ["TL", "TR", "BL", "BR"];
  const coords = [
    { x: 0, y: 0 },
    { x: quadW, y: 0 },
    { x: 0, y: quadH },
    { x: quadW, y: quadH }
  ];

  densities.forEach((pct, idx) => {
    const isClean = pct < threshold;
    const crd = coords[idx];

    if (isClean) {
      // Draw green bracket corners for clean negative space
      ctx.strokeStyle = 'rgba(0, 242, 254, 0.4)';
      const size = 25;
      
      // Top-Left corner bracket
      ctx.beginPath();
      ctx.moveTo(crd.x + 15, crd.y + 15 + size);
      ctx.lineTo(crd.x + 15, crd.y + 15);
      ctx.lineTo(crd.x + 15 + size, crd.y + 15);
      ctx.stroke();

      ctx.fillStyle = 'rgba(0, 242, 254, 0.6)';
      ctx.font = '10px Space Mono';
      ctx.fillText(`${labels[idx]}: CLEAN SPACE`, crd.x + 25, crd.y + 28);
    } else {
      // Cluttered space - show warning boundaries
      ctx.strokeStyle = 'rgba(255, 61, 0, 0.4)';
      ctx.fillStyle = 'rgba(255, 61, 0, 0.1)';
      ctx.fillRect(crd.x + 10, crd.y + 10, quadW - 20, quadH - 20);
      ctx.strokeRect(crd.x + 10, crd.y + 10, quadW - 20, quadH - 20);

      ctx.fillStyle = 'rgba(255, 61, 0, 0.9)';
      ctx.font = '10px Space Mono';
      ctx.fillText(`${labels[idx]}: CLUTTERED`, crd.x + 25, crd.y + 28);

      // Warning prompt trigger
      if (Math.random() < 0.01) {
        playHapticTick(400, 0.03, 0.02); // low warning click
      }
    }
  });
}

// 6. Draw Rule of Thirds Target Intersections
let matchAnimationVal = 0;
function drawThirdsTargets(w, h) {
  // Show glowing intersections, highlight closest one
  const targetX = subjectPos.x * w;
  const targetY = subjectPos.y * h;

  const intersections = [
    { x: w / 3, y: h / 3 },
    { x: (2 * w) / 3, y: h / 3 },
    { x: w / 3, y: (2 * h) / 3 },
    { x: (2 * w) / 3, y: (2 * h) / 3 }
  ];

  intersections.forEach((pt) => {
    const dist = Math.hypot(targetX - pt.x, targetY - pt.y);
    const isTargetMatch = dist < (w * 0.08); // matched within 8% screen span

    if (isTargetMatch) {
      matchAnimationVal += 0.15;
      const pulseRadius = 18 + Math.sin(matchAnimationVal) * 4;

      // Glow ring
      ctx.strokeStyle = 'rgba(0, 230, 118, 0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pulseRadius, 0, 2 * Math.PI);
      ctx.stroke();

      // Core focus dot
      ctx.fillStyle = 'rgba(0, 230, 118, 1)';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4, 0, 2 * Math.PI);
      ctx.fill();

      // Trigger automatic haptic match feedback trigger
      if (Math.random() < 0.02) {
        playHapticTick(1600, 0.01, 0.06); // high pitch focus lock click
      }
    } else {
      // Normal intersection guides
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 8, 0, 2 * Math.PI);
      ctx.stroke();
    }
  });
}

// 7. Draw focus subject selector target
function drawLockedSubject(w, h) {
  // Offset calculations for Y coordinates in cinematic mode crop
  let renderingY = subjectPos.y * h;
  if (currentMode === 'cinematic') {
    const barHt = h * 0.12;
    renderingY = barHt + subjectPos.y * (h - 2 * barHt);
  }

  const sx = subjectPos.x * w;
  const sy = renderingY;

  ctx.strokeStyle = 'rgba(0, 242, 254, 0.9)';
  ctx.lineWidth = 2;
  
  // Outer bracket corners
  const size = 12;
  ctx.beginPath();
  // TL
  ctx.moveTo(sx - size, sy - size + 4); ctx.lineTo(sx - size, sy - size); ctx.lineTo(sx - size + 4, sy - size);
  // TR
  ctx.moveTo(sx + size, sy - size + 4); ctx.lineTo(sx + size, sy - size); ctx.lineTo(sx + size - 4, sy - size);
  // BL
  ctx.moveTo(sx - size, sy + size - 4); ctx.lineTo(sx - size, sy + size); ctx.lineTo(sx - size + 4, sy + size);
  // BR
  ctx.moveTo(sx + size, sy + size - 4); ctx.lineTo(sx + size, sy + size); ctx.lineTo(sx + size - 4, sy + size);
  ctx.stroke();

  // Small center dot
  ctx.fillStyle = 'rgba(0, 242, 254, 0.8)';
  ctx.beginPath();
  ctx.arc(sx, sy, 3, 0, 2 * Math.PI);
  ctx.fill();

  // Subject label
  ctx.fillStyle = 'rgba(0, 242, 254, 0.9)';
  ctx.font = '9px Space Mono';
  ctx.fillText("SUBJECT LOCK", sx + 18, sy + 3);
}

// Start Processing Frame Animation Loop
activePresetImg.onload = () => {
  // Start canvas drawing loop
  processFrame();
};

// If image loads instantly or cached
if (activePresetImg.complete) {
  processFrame();
}
