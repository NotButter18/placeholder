// HTML UI Elements
const flText = document.getElementById('label-text');
const ca = document.getElementById('clear-btn');
const canvas = document.getElementById('vs');
const ctx = canvas.getContext('2d');

const controlsPanel = document.getElementById('controls-panel');
const controlsToggle = document.getElementById('controls-toggle');
const playlistQueue = document.getElementById('playlist-queue');
const layoutSelect = document.getElementById('layout-select');
const presetSelect = document.getElementById('preset-select');
const themeSelect = document.getElementById('theme-select');
const bgSelect = document.getElementById('bg-select');
const volumeSlider = document.getElementById('volume-slider');
const volumeVal = document.getElementById('volume-val');
const sensitivitySlider = document.getElementById('sensitivity-slider');
const sensitivityVal = document.getElementById('sensitivity-val');
const tempoSlider = document.getElementById('tempo-slider');
const tempoVal = document.getElementById('tempo-val');
const pitchSlider = document.getElementById('pitch-slider');
const pitchVal = document.getElementById('pitch-val');
const reverbMixSlider = document.getElementById('reverb-mix-slider');
const reverbMixVal = document.getElementById('reverb-mix-val');
const reverbSizeSlider = document.getElementById('reverb-size-slider');
const reverbSizeVal = document.getElementById('reverb-size-val');
const bassSlider = document.getElementById('bass-slider');
const bassVal = document.getElementById('bass-val');
const muffleToggle = document.getElementById('muffle-toggle');
const particlesToggle = document.getElementById('particles-toggle');
const customThemeRow = document.getElementById('custom-theme-row');
const colorPicker1 = document.getElementById('color-picker-1');
const colorPicker2 = document.getElementById('color-picker-2');

// Audio Graph State
let audioContext = null;
let audio = new Audio();
audio.crossOrigin = "anonymous";
let source = null;
let filterNode = null;
let bassBoostNode = null;
let pitchShifter = null;
let convolverNode = null;
let dryGain = null;
let wetGain = null;
let masterGain = null;
let analyser = null;
let audioGraphCreated = false;

// Playlist State
let playlist = [];
let currentTrackIndex = -1;

// Visualizer State
const smoothedHeights = [];
let particles = [];

// Fallback for Canvas roundRect
if (!ctx.roundRect) {
    ctx.roundRect = function (x, y, w, h, r) {
        if (w < 2 * r) r = w / 2;
        if (h < 2 * r) r = h / 2;
        this.beginPath();
        this.moveTo(x + r, y);
        this.arcTo(x + w, y, x + w, y + h, r);
        this.arcTo(x + w, y + h, x, y + h, r);
        this.arcTo(x, y + h, x, y, r);
        this.arcTo(x, y, x + w, y, r);
        this.closePath();
        return this;
    };
}

// ==========================================
// 1. Jungle Pitch Shifter Class (Web Audio DSP)
// ==========================================
class Jungle {
    constructor(context) {
        this.context = context;
        this.input = context.createGain();
        this.output = context.createGain();

        this.delayTime = 0.100;
        this.fadeTime = 0.050;
        this.bufferTime = 0.100;

        // Delay modulation sources
        this.mod1 = context.createBufferSource();
        this.mod2 = context.createBufferSource();
        this.mod3 = context.createBufferSource();
        this.mod4 = context.createBufferSource();

        this.shiftDownBuffer = this.createDelayTimeBuffer(this.bufferTime, this.fadeTime, false);
        this.shiftUpBuffer = this.createDelayTimeBuffer(this.bufferTime, this.fadeTime, true);

        this.mod1.buffer = this.shiftDownBuffer;
        this.mod2.buffer = this.shiftDownBuffer;
        this.mod3.buffer = this.shiftUpBuffer;
        this.mod4.buffer = this.shiftUpBuffer;

        this.mod1.loop = true;
        this.mod2.loop = true;
        this.mod3.loop = true;
        this.mod4.loop = true;

        this.mod1Gain = context.createGain();
        this.mod2Gain = context.createGain();
        this.mod3Gain = context.createGain();
        this.mod4Gain = context.createGain();

        this.mod3Gain.gain.value = 0;
        this.mod4Gain.gain.value = 0;

        this.mod1.connect(this.mod1Gain);
        this.mod2.connect(this.mod2Gain);
        this.mod3.connect(this.mod3Gain);
        this.mod4.connect(this.mod4Gain);

        this.modGain1 = context.createGain();
        this.modGain2 = context.createGain();

        this.delay1 = context.createDelay();
        this.delay2 = context.createDelay();

        this.mod1Gain.connect(this.modGain1);
        this.mod2Gain.connect(this.modGain2);
        this.mod3Gain.connect(this.modGain1);
        this.mod4Gain.connect(this.modGain2);

        this.modGain1.connect(this.delay1.delayTime);
        this.modGain2.connect(this.delay2.delayTime);

        // Crossfading
        this.fade1 = context.createBufferSource();
        this.fade2 = context.createBufferSource();
        this.fadeBuffer = this.createFadeBuffer(this.bufferTime, this.fadeTime);

        this.fade1.buffer = this.fadeBuffer;
        this.fade2.buffer = this.fadeBuffer;
        this.fade1.loop = true;
        this.fade2.loop = true;

        this.mix1 = context.createGain();
        this.mix2 = context.createGain();
        this.mix1.gain.value = 0;
        this.mix2.gain.value = 0;

        this.fade1.connect(this.mix1.gain);
        this.fade2.connect(this.mix2.gain);

        this.input.connect(this.delay1);
        this.input.connect(this.delay2);
        this.delay1.connect(this.mix1);
        this.delay2.connect(this.mix2);
        this.mix1.connect(this.output);
        this.mix2.connect(this.output);

        // Start delay modulation
        const t = context.currentTime + 0.050;
        const t2 = t + this.bufferTime - this.fadeTime;

        this.mod1.start(t);
        this.mod2.start(t2);
        this.mod3.start(t);
        this.mod4.start(t2);
        this.fade1.start(t);
        this.fade2.start(t2);

        this.setDelay(this.delayTime);
    }

    createFadeBuffer(activeTime, fadeTime) {
        const length1 = activeTime * this.context.sampleRate;
        const length2 = (activeTime - 2 * fadeTime) * this.context.sampleRate;
        const length = length1 + length2;
        const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
        const p = buffer.getChannelData(0);

        const fadeLength = fadeTime * this.context.sampleRate;
        const fadeIndex1 = fadeLength;
        const fadeIndex2 = length1 - fadeLength;

        for (let i = 0; i < length1; ++i) {
            let value;
            if (i < fadeIndex1) {
                value = Math.sqrt(i / fadeLength);
            } else if (i >= fadeIndex2) {
                value = Math.sqrt(1 - (i - fadeIndex2) / fadeLength);
            } else {
                value = 1;
            }
            p[i] = value;
        }

        for (let i = length1; i < length; ++i) {
            p[i] = 0;
        }

        return buffer;
    }

    createDelayTimeBuffer(activeTime, fadeTime, shiftUp) {
        const length1 = activeTime * this.context.sampleRate;
        const length2 = (activeTime - 2 * fadeTime) * this.context.sampleRate;
        const length = length1 + length2;
        const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
        const p = buffer.getChannelData(0);

        for (let i = 0; i < length1; ++i) {
            if (shiftUp) {
                p[i] = (length1 - i) / length;
            } else {
                p[i] = i / length1;
            }
        }

        for (let i = length1; i < length; ++i) {
            p[i] = 0;
        }

        return buffer;
    }

    setDelay(delayTime) {
        this.modGain1.gain.setTargetAtTime(0.5 * delayTime, this.context.currentTime, 0.010);
        this.modGain2.gain.setTargetAtTime(0.5 * delayTime, this.context.currentTime, 0.010);
    }

    setPitchOffset(mult) {
        if (mult > 0) { // pitch up
            this.mod1Gain.gain.setTargetAtTime(0, this.context.currentTime, 0.010);
            this.mod2Gain.gain.setTargetAtTime(0, this.context.currentTime, 0.010);
            this.mod3Gain.gain.setTargetAtTime(1, this.context.currentTime, 0.010);
            this.mod4Gain.gain.setTargetAtTime(1, this.context.currentTime, 0.010);
        } else { // pitch down
            this.mod1Gain.gain.setTargetAtTime(1, this.context.currentTime, 0.010);
            this.mod2Gain.gain.setTargetAtTime(1, this.context.currentTime, 0.010);
            this.mod3Gain.gain.setTargetAtTime(0, this.context.currentTime, 0.010);
            this.mod4Gain.gain.setTargetAtTime(0, this.context.currentTime, 0.010);
        }
        this.setDelay(this.delayTime * Math.abs(mult));
    }
}

// ==========================================
// 2. Synthetic Reverb Generator
// ==========================================
function createImpulseResponse(context, duration, decay = 2.0) {
    const sampleRate = context.sampleRate;
    const length = sampleRate * duration;
    const impulse = context.createBuffer(2, length, sampleRate);

    for (let channel = 0; channel < 2; channel++) {
        const channelData = impulse.getChannelData(channel);
        for (let i = 0; i < length; i++) {
            // Decaying white noise
            channelData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
        }
    }
    return impulse;
}

// ==========================================
// 3. Audio UI Event Handlers
// ==========================================
controlsToggle.addEventListener('click', () => {
    controlsPanel.classList.toggle('open');
});

volumeSlider.addEventListener('input', (e) => {
    volumeVal.innerText = `${e.target.value}%`;
    updateVolume();
});

sensitivitySlider.addEventListener('input', (e) => {
    sensitivityVal.innerText = `${parseFloat(e.target.value).toFixed(1)}x`;
});

tempoSlider.addEventListener('input', (e) => {
    tempoVal.innerText = `${parseFloat(e.target.value).toFixed(2)}x`;
    updateTempo();
});

pitchSlider.addEventListener('input', (e) => {
    const val = parseInt(e.target.value);
    pitchVal.innerText = val > 0 ? `+${val} semitones` : `${val} semitones`;
    updatePitch();
});

reverbMixSlider.addEventListener('input', (e) => {
    reverbMixVal.innerText = `${e.target.value}%`;
    updateReverbMix();
});

reverbSizeSlider.addEventListener('input', (e) => {
    reverbSizeVal.innerText = `${parseFloat(e.target.value).toFixed(1)}s`;
    updateReverbSize();
});

bassSlider.addEventListener('input', (e) => {
    bassVal.innerText = `${e.target.value} dB`;
    updateBassBoost();
});

muffleToggle.addEventListener('change', () => {
    updateMuffle();
});

presetSelect.addEventListener('change', (e) => {
    applyPreset(e.target.value);
});

bgSelect.addEventListener('change', () => {
    updateBackground();
});

themeSelect.addEventListener('change', () => {
    if (themeSelect.value === 'custom') {
        customThemeRow.style.display = 'grid';
    } else {
        customThemeRow.style.display = 'none';
    }
});

// ==========================================
// 4. DSP Adjustment Logic
// ==========================================
function updateVolume() {
    if (!audioGraphCreated) return;
    const vol = parseFloat(volumeSlider.value) / 100;
    masterGain.gain.setTargetAtTime(vol, audioContext.currentTime, 0.015);
}

function updateTempo() {
    audio.playbackRate = parseFloat(tempoSlider.value);
    audio.preservesPitch = true;
}

function updatePitch() {
    if (!audioGraphCreated) return;
    const pitch = parseInt(pitchSlider.value);
    const ratio = Math.pow(2, pitch / 12);
    pitchShifter.setPitchOffset(ratio - 1.0);
}

function updateReverbMix() {
    if (!audioGraphCreated) return;
    const mix = parseFloat(reverbMixSlider.value) / 100;
    dryGain.gain.setTargetAtTime(1 - mix, audioContext.currentTime, 0.015);
    wetGain.gain.setTargetAtTime(mix, audioContext.currentTime, 0.015);
}

function updateReverbSize() {
    if (!audioGraphCreated) return;
    const size = parseFloat(reverbSizeSlider.value);
    const newBuffer = createImpulseResponse(audioContext, size, 2.0);
    convolverNode.buffer = newBuffer;
}

function updateBassBoost() {
    if (!audioGraphCreated) return;
    const gain = parseFloat(bassSlider.value);
    bassBoostNode.gain.setTargetAtTime(gain, audioContext.currentTime, 0.015);
}

function updateMuffle() {
    if (!audioGraphCreated) return;
    const isMuffled = muffleToggle.checked;
    const freq = isMuffled ? 750 : 20000;
    filterNode.frequency.setTargetAtTime(freq, audioContext.currentTime, 0.02);
}

function updateBackground() {
    const bg = bgSelect.value;
    document.body.className = ''; // Clear background classes
    if (bg === 'solid') {
        document.body.classList.add('bg-solid');
    } else if (bg === 'neoncore') {
        document.body.classList.add('bg-neoncore');
    }
}

function applyPreset(preset) {
    let tempo = 1.0;
    let pitch = 0;
    let reverbMix = 0;
    let reverbSize = 2.0;
    let bass = 0;
    let muffle = false;

    switch (preset) {
        case 'slowed':
            tempo = 0.80;
            pitch = -2;
            reverbMix = 50;
            reverbSize = 3.5;
            bass = 8;
            muffle = false;
            break;
        case 'nightcore':
            tempo = 1.05;
            pitch = 2;
            reverbMix = 10;
            reverbSize = 1.5;
            bass = 2;
            muffle = false;
            break;
        case 'underwater':
            tempo = 0.90;
            pitch = -1;
            reverbMix = 45;
            reverbSize = 3.0;
            bass = 4;
            muffle = true;
            break;
        case 'bassboost':
            tempo = 1.0;
            pitch = 0;
            reverbMix = 15;
            reverbSize = 2.0;
            bass = 10;
            muffle = false;
            break;
        default:
            break;
    }

    tempoSlider.value = tempo;
    tempoVal.innerText = `${tempo.toFixed(2)}x`;

    pitchSlider.value = pitch;
    pitchVal.innerText = pitch > 0 ? `+${pitch} semitones` : `${pitch} semitones`;

    reverbMixSlider.value = reverbMix;
    reverbMixVal.innerText = `${reverbMix}%`;

    reverbSizeSlider.value = reverbSize;
    reverbSizeVal.innerText = `${reverbSize.toFixed(1)}s`;

    bassSlider.value = bass;
    bassVal.innerText = `${bass} dB`;

    muffleToggle.checked = muffle;

    updateTempo();
    if (audioGraphCreated) {
        updatePitch();
        updateReverbMix();
        updateReverbSize();
        updateBassBoost();
        updateMuffle();
    }
}

// ==========================================
// 5. Playlist Management Logic
// ==========================================
function renderPlaylist() {
    if (!playlist.length) {
        playlistQueue.innerHTML = '<div class="empty-playlist">No songs uploaded. Select files above!</div>';
        return;
    }

    playlistQueue.innerHTML = '';
    playlist.forEach((track, index) => {
        const item = document.createElement('div');
        item.className = 'playlist-item' + (index === currentTrackIndex ? ' active' : '');
        item.innerHTML = `
            <span class="playlist-item-name">${track.name}</span>
            <span class="playlist-item-duration" id="dur-${index}">--:--</span>
        `;

        item.addEventListener('click', () => {
            playTrackIndex(index);
        });

        playlistQueue.appendChild(item);

        // Fetch duration programmatically
        const tempAudio = new Audio(track.objectUrl);
        tempAudio.onloadedmetadata = () => {
            const minutes = Math.floor(tempAudio.duration / 60);
            const seconds = Math.floor(tempAudio.duration % 60).toString().padStart(2, '0');
            const durEl = document.getElementById(`dur-${index}`);
            if (durEl) {
                durEl.innerText = `${minutes}:${seconds}`;
            }
        };
    });
}

function playTrackIndex(index) {
    if (index < 0 || index >= playlist.length) return;

    currentTrackIndex = index;
    renderPlaylist();

    flText.innerText = playlist[index].name;

    // Load file and play
    audio.src = playlist[index].objectUrl;
    audio.oncanplaythrough = () => {
        audio.play().catch(err => {
            console.warn("Playback error or autoplay blocked:", err);
        });
        setupAudioGraph();
    };

    // Auto play next track when finished
    audio.onended = () => {
        playNextTrack();
    };
}

function playNextTrack() {
    if (playlist.length === 0) return;
    const nextIndex = (currentTrackIndex + 1) % playlist.length;
    playTrackIndex(nextIndex);
}

function selectAudio() {
    if (!this.files.length) return;

    // Resume AudioContext if suspended
    if (audioContext && audioContext.state === 'suspended') {
        audioContext.resume();
    }

    const previousPlaylistLength = playlist.length;

    // Add selected files to the playlist array
    for (let i = 0; i < this.files.length; i++) {
        const file = this.files[i];
        playlist.push({
            file: file,
            name: file.name,
            objectUrl: URL.createObjectURL(file)
        });
    }

    renderPlaylist();

    // If no song is currently playing, start playing the first of the newly added tracks
    if (currentTrackIndex === -1) {
        playTrackIndex(previousPlaylistLength);
    }
}

// Add event listener to file input
const fileInput = document.getElementById('input');
fileInput.addEventListener('change', selectAudio);

// Clear Audio / Playlist Handler
ca.onclick = function () {
    audio.pause();
    audio.src = "";
    flText.innerText = "SELECT AUDIO";
    fileInput.value = "";

    // Clean up URLs
    playlist.forEach(track => {
        URL.revokeObjectURL(track.objectUrl);
    });
    playlist = [];
    currentTrackIndex = -1;
    renderPlaylist();

    if (ctx && canvas) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
};

// Global click event to resume AudioContext (browser compliance)
document.body.addEventListener('click', () => {
    if (audioContext && audioContext.state === 'suspended') {
        audioContext.resume();
    }
}, { once: true });

function setupAudioGraph() {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }

    if (!audioGraphCreated) {
        // 1. Media source node
        source = audioContext.createMediaElementSource(audio);

        // 2. Bass boost filter (lowshelf)
        bassBoostNode = audioContext.createBiquadFilter();
        bassBoostNode.type = 'lowshelf';
        bassBoostNode.frequency.value = 150;
        bassBoostNode.Q.value = 1.0;
        bassBoostNode.gain.value = parseFloat(bassSlider.value);

        // 3. Low-pass filter (underwater effect)
        filterNode = audioContext.createBiquadFilter();
        filterNode.type = 'lowpass';
        filterNode.frequency.value = muffleToggle.checked ? 750 : 20000;
        filterNode.Q.value = 1.0;

        // 4. Pitch shifter (Jungle module)
        pitchShifter = new Jungle(audioContext);

        // 5. Reverb Convolver
        convolverNode = audioContext.createConvolver();
        const size = parseFloat(reverbSizeSlider.value);
        convolverNode.buffer = createImpulseResponse(audioContext, size, 2.0);

        dryGain = audioContext.createGain();
        wetGain = audioContext.createGain();

        const mix = parseFloat(reverbMixSlider.value) / 100;
        dryGain.gain.value = 1 - mix;
        wetGain.gain.value = mix;

        // 6. Master gain node
        masterGain = audioContext.createGain();
        masterGain.gain.value = parseFloat(volumeSlider.value) / 100;

        // 7. Analyser node (Tuned for snappiness)
        analyser = audioContext.createAnalyser();
        analyser.fftSize = window.innerWidth < 800 ? 128 : 256;
        analyser.smoothingTimeConstant = 0.65; // Snappier response

        // --- Connections ---
        // Source -> Bass Boost -> Lowpass -> Pitch Shift input
        source.connect(bassBoostNode);
        bassBoostNode.connect(filterNode);
        filterNode.connect(pitchShifter.input);

        // Pitch Shift output -> dry gain -> master gain
        // Pitch Shift output -> convolver -> wet gain -> master gain
        pitchShifter.output.connect(dryGain);
        pitchShifter.output.connect(convolverNode);
        convolverNode.connect(wetGain);

        dryGain.connect(masterGain);
        wetGain.connect(masterGain);

        // Master -> Analyser -> Output
        masterGain.connect(analyser);
        analyser.connect(audioContext.destination);

        audioGraphCreated = true;

        // Setup draw loop
        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        draw(dataArray, bufferLength);
    }

    // Set initial DSP state
    updateVolume();
    updateTempo();
    updatePitch();
    updateReverbMix();
    updateReverbSize();
    updateBassBoost();
    updateMuffle();
}

// ==========================================
// 6. Beat-Reactive Particle Class
// ==========================================
class Particle {
    constructor(w, h) {
        this.x = Math.random() * w;
        this.y = Math.random() * h;
        this.size = Math.random() * 2.2 + 0.6;
        this.speedX = (Math.random() - 0.5) * 0.08;
        this.speedY = -(Math.random() * 0.12 + 0.04); // Extremely slow drifting upward
        this.alpha = Math.random() * 0.28 + 0.04;
    }

    update(w, h, speedMultiplier) {
        this.x += this.speedX * speedMultiplier;
        this.y += this.speedY * speedMultiplier;

        // Wrap around smoothly
        if (this.y < 0) {
            this.y = h;
            this.x = Math.random() * w;
        }
        if (this.x < 0 || this.x > w) {
            this.x = Math.random() * w;
        }
    }

    draw(ctx, baseColor) {
        ctx.save();
        ctx.globalAlpha = this.alpha;
        ctx.fillStyle = baseColor;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

function initParticles(w, h) {
    particles = [];
    const count = w < 800 ? 30 : 60;
    for (let i = 0; i < count; i++) {
        particles.push(new Particle(w, h));
    }
}

// Canvas size management
function resizeCanvas() {
    canvas.width = canvas.clientWidth;
    canvas.height = canvas.clientHeight;
    initParticles(canvas.width, canvas.height);
}

// Initialize canvas sizing
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

// ==========================================
// 7. Theme Gradient Helper
// ==========================================
function getThemeColors(theme, baseHue, index, relIndex, count, x1, y1, x2, y2) {
    const grad = ctx.createLinearGradient(x1, y1, x2, y2);
    switch (theme) {
        case 'rainbow':
            grad.addColorStop(0, `hsla(${(baseHue + index * 2.5) % 360}, 95%, 60%, 0.85)`);
            grad.addColorStop(1, `hsla(${(baseHue + index * 2.5 + 85) % 360}, 100%, 45%, 0.85)`);
            break;
        case 'cyberpunk':
            grad.addColorStop(0, 'rgba(0, 242, 254, 0.95)');   // Neon Cyan
            grad.addColorStop(1, 'rgba(254, 1, 154, 0.95)');   // Neon Magenta
            break;
        case 'sunset':
            grad.addColorStop(0, 'rgba(255, 94, 98, 0.95)');   // Coral Orange
            grad.addColorStop(1, 'rgba(123, 29, 137, 0.95)');  // Deep Purple
            break;
        case 'acid':
            grad.addColorStop(0, 'rgba(0, 255, 135, 0.95)');   // Lime Green
            grad.addColorStop(1, 'rgba(0, 128, 128, 0.95)');   // Teal
            break;
        case 'mono':
            grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)'); // Pure White
            grad.addColorStop(1, 'rgba(65, 65, 65, 0.95)');     // Dark Silver
            break;
        case 'custom':
            grad.addColorStop(0, colorPicker1.value);
            grad.addColorStop(1, colorPicker2.value);
            break;
        default:
            grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)'); // Pure White
            grad.addColorStop(1, 'rgba(65, 65, 65, 0.95)');     // Dark Silver
            break;
    }
    return grad;
}

// ==========================================
// 8. Visualizer Draw Loop
// ==========================================
function draw(dataArray, bufferLength) {
    requestAnimationFrame(() => draw(dataArray, bufferLength));

    if (!audioGraphCreated) return;

    analyser.getByteFrequencyData(dataArray);

    const layout = layoutSelect.value;
    const theme = themeSelect.value;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const minDim = Math.min(canvas.width, canvas.height);

    // 1. Calculate Beat Intensity (Bass analysis, frequencies below ~150Hz)
    let bassSum = 0;
    const bassEndIndex = Math.max(3, Math.floor(bufferLength * 0.12));
    for (let i = 0; i < bassEndIndex; i++) {
        bassSum += dataArray[i];
    }
    const bassAverage = bassSum / bassEndIndex;
    const bassIntensity = bassAverage / 255; // 0.0 to 1.0

    // Extremely subtle canvas scaling pulse based on bass
    const pulseScale = 1 + bassIntensity * 0.02;
    canvas.style.transform = `scale(${pulseScale})`;

    // 2. Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 3. Update & Draw Background Particles
    if (particlesToggle.checked) {
        const speedMultiplier = 1 + bassIntensity * 1.5;
        const particleColor = `rgba(255, 255, 255, ${0.08 + bassIntensity * 0.12})`;
        particles.forEach(p => {
            p.update(canvas.width, canvas.height, speedMultiplier);
            p.draw(ctx, particleColor);
        });
    }

    // 4. Setup Drawing Constants
    const startOffset = 2;
    const endOffset = Math.floor(bufferLength * 0.72);
    const effectiveLength = endOffset - startOffset;

    // Fill smoothed heights array if empty or resized
    if (smoothedHeights.length !== bufferLength) {
        smoothedHeights.length = 0;
        for (let i = 0; i < bufferLength; i++) {
            smoothedHeights.push(0);
        }
    }

    // Dynamic HSL base color cycle
    const baseHue = (Date.now() / 90) % 360;
    const visualReactivity = parseFloat(sensitivitySlider.value);

    if (layout === 'linear' || layout === 'symmetric') {
        const isSmall = window.innerWidth < 800;
        const barWidth = isSmall ? 5 : 9;
        const spacing = isSmall ? 4 : 7;
        const totalWidth = effectiveLength * (barWidth + spacing);
        let x = (canvas.width - totalWidth) / 2;

        // Reduced maxBarHeight to prevent visual clipping
        const maxBarHeight = layout === 'linear' ? canvas.height * 0.6 : canvas.height * 0.24;

        for (let i = startOffset; i < endOffset; i++) {
            const relIndex = (i - startOffset) / effectiveLength;

            // Quadratic frequency-dependent boost
            const boost = 1.0 + Math.pow(relIndex, 1.8) * 1.5;

            // Subtract noise threshold of 35 to make bars drop near zero
            const normalized = Math.max(0, dataArray[i] - 35) / (255 - 35);
            const targetHeight = normalized * boost * maxBarHeight * visualReactivity;

            // Snappier interpolation smoothing (0.58 previous / 0.42 target)
            smoothedHeights[i] = smoothedHeights[i] * 0.58 + targetHeight * 0.42;

            // Force a minimum height of 5px so bars don't completely disappear
            const barHeight = Math.max(5, Math.min(maxBarHeight * 1.5, smoothedHeights[i]));

            // Draw rounded bar with gradient
            ctx.beginPath();

            // Layout Y coordinate mapping
            let y, h;
            if (layout === 'linear') {
                y = canvas.height - barHeight - 15;
                h = barHeight;
            } else {
                y = cy - barHeight;
                h = barHeight * 2;
            }

            const barGrad = getThemeColors(theme, baseHue, i, relIndex, effectiveLength, x, y, x, y + h);
            ctx.fillStyle = barGrad;

            ctx.roundRect(x, y, barWidth, h, barWidth / 2);
            ctx.fill();

            x += barWidth + spacing;
        }
    } else if (layout === 'circular') {
        // Reduced baseRadius and maxRadius to fit within canvas boundary
        const baseRadius = minDim * 0.12 + bassIntensity * 12;

        // Draw central glowing neon aura
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, baseRadius - 5, 0, Math.PI * 2);
        const aura = ctx.createRadialGradient(cx, cy, 0, cx, cy, baseRadius + 30);
        aura.addColorStop(0, 'rgba(10, 5, 22, 0.8)');
        if (theme !== 'mono') {
            aura.addColorStop(0.7, `hsla(${baseHue % 360}, 85%, 60%, 0.04)`);
        } else {
            aura.addColorStop(0.7, 'rgba(255, 255, 255, 0.03)');
        }
        aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = aura;
        ctx.fill();
        ctx.restore();

        const isSmall = window.innerWidth < 800;
        const barWidth = isSmall ? 3 : 5.5;
        const maxRadius = minDim * 0.20;

        for (let i = startOffset; i < endOffset; i++) {
            const relIndex = (i - startOffset) / effectiveLength;

            // Quadratic frequency boost
            const boost = 1.0 + Math.pow(relIndex, 1.8) * 1.6;
            const normalized = Math.max(0, dataArray[i] - 35) / (255 - 35);

            const targetHeight = normalized * boost * maxRadius * visualReactivity;
            smoothedHeights[i] = smoothedHeights[i] * 0.58 + targetHeight * 0.42;

            // Force a minimum height of 5px so bars don't completely disappear
            const barHeight = Math.max(5, Math.min(maxRadius * 1.5, smoothedHeights[i]));

            // Map index to a full circle + rotation offset
            const rotationOffset = Date.now() / 20000;
            const angle = (relIndex * Math.PI * 2) + rotationOffset;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);

            const rStart = baseRadius;
            const rEnd = baseRadius + barHeight;

            const xStart = cx + cos * rStart;
            const yStart = cy + sin * rStart;
            const xEnd = cx + cos * rEnd;
            const yEnd = cy + sin * rEnd;

            // Gradient stroke radiating outward
            const barGrad = getThemeColors(theme, baseHue, i, relIndex, effectiveLength, xStart, yStart, xEnd, yEnd);

            ctx.strokeStyle = barGrad;
            ctx.lineWidth = barWidth;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(xStart, yStart);
            ctx.lineTo(xEnd, yEnd);
            ctx.stroke();
        }
    }
}