const videoElement = document.getElementById('camera-video');
const canvasElement = document.getElementById('visualization-canvas');
const canvasCtx = canvasElement.getContext('2d');
const replayCanvas = document.getElementById('replay-canvas');
const replayCtx = replayCanvas.getContext('2d');
const btnStartRecord = document.getElementById('btn-start-record');
const btnStopRecord = document.getElementById('btn-stop-record');
const btnApprove = document.getElementById('btn-approve');
const btnRetry = document.getElementById('btn-retry');
const previewOverlay = document.getElementById('preview-overlay');
const frameCounter = document.getElementById('frame-counter');
const recordingTime = document.getElementById('recording-time');
const liveIndicator = document.getElementById('live-indicator');
const apiStatusCard = document.getElementById('api-status-card');
const apiStatusMessage = document.getElementById('api-status-message');
const currentTargetName = document.getElementById('current-target-name');
const targetSignImage = document.getElementById('target-sign-image');
const btnPrevSign = document.getElementById('btn-prev-sign');
const btnNextSign = document.getElementById('btn-next-sign');
const btnToggleCamera = document.getElementById('btn-toggle-camera');
const camOnSvg = document.querySelector('.cam-on-svg');
const camOffSvg = document.querySelector('.cam-off-svg');
const totalSubmitsEl = document.getElementById('total-submits');

// DOM elements for full-screen modal
const modal = document.getElementById('full-screen-modal');
const modalTitle = document.getElementById('modal-title');
const modalSubtitle = document.getElementById('modal-subtitle');
const modalCanvas = document.getElementById('modal-replay-canvas');
const modalCtx = modalCanvas.getContext('2d');
const btnCloseModal = document.getElementById('btn-close-modal');
const btnCloseModalBottom = document.getElementById('btn-close-modal-bottom');
const btnDownloadAll = document.getElementById('btn-download-all');

let isRecording = false;
let cameraEnabled = true;
let recordedSequence = [];
let startTime = 0;
let timerInterval = null;
let modalReplayInterval = null;

// Target Signs management
const targetSigns = [
    { name: 'Letra A', img: 'static/a.jpg' },
    { name: 'Letra CH', img: 'static/ch.jpg' },
    { name: 'Letra C', img: 'static/c.jpg' },
    { name: 'Letra L', img: 'static/l.jpg' },
    { name: 'Letra LL', img: 'static/ll.jpg' }
];
let currentTargetIndex = 0;

function setCameraState(enabled) {
    cameraEnabled = enabled;
    if (enabled) {
        camera.start();
        camOnSvg.style.display = 'block';
        camOffSvg.style.display = 'none';
        liveIndicator.style.opacity = '1';
    } else {
        camera.stop();
        camOnSvg.style.display = 'none';
        camOffSvg.style.display = 'block';
        liveIndicator.style.opacity = '0.3';
    }
}

btnToggleCamera.onclick = () => setCameraState(!cameraEnabled);

btnPrevSign.onclick = () => {
    currentTargetIndex = (currentTargetIndex - 1 + targetSigns.length) % targetSigns.length;
    updateTargetUI();
};

btnNextSign.onclick = () => {
    currentTargetIndex = (currentTargetIndex + 1) % targetSigns.length;
    updateTargetUI();
};

function updateTargetUI() {
    const current = targetSigns[currentTargetIndex];
    currentTargetName.innerText = current.name;
    targetSignImage.src = current.img;
    targetSignImage.alt = current.name;
}

async function fetchStats() {
    try {
        const res = await fetch('/api/stats');
        const stats = await res.json();
        updateStatsUI(stats);
    } catch (e) { console.error('Error fetching stats:', e); }
}

function updateStatsUI(stats) {
    if (stats && stats.total !== undefined && totalSubmitsEl) {
        totalSubmitsEl.innerText = stats.total;
    }
}

fetchStats();
updateTargetUI();

const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]
];

const POSE_CONNECTIONS = [
    [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24]
];

// Initialize MediaPipe Holistic
const holistic = new Holistic({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/holistic/${file}`
});

holistic.setOptions({
    modelComplexity: 1,
    smoothLandmarks: true,
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5
});

holistic.onResults(onResults);

function onResults(results) {
    // Resize canvas if needed
    if (canvasElement.width !== videoElement.videoWidth) {
        canvasElement.width = videoElement.videoWidth;
        canvasElement.height = videoElement.videoHeight;
    }

    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
    
    // Draw landmarks for visual feedback
    if (window.drawConnectors && window.drawLandmarks) {
        window.drawConnectors(canvasCtx, results.poseLandmarks, POSE_CONNECTIONS, {color: '#6366f1', lineWidth: 2});
        window.drawLandmarks(canvasCtx, results.poseLandmarks, {color: '#6351f1', lineWidth: 1, radius: 2});
        window.drawConnectors(canvasCtx, results.leftHandLandmarks, HAND_CONNECTIONS, {color: '#22c55e', lineWidth: 1.5});
        window.drawLandmarks(canvasCtx, results.leftHandLandmarks, {color: '#22c55e', lineWidth: 1, radius: 1.5});
        window.drawConnectors(canvasCtx, results.rightHandLandmarks, HAND_CONNECTIONS, {color: '#ef4444', lineWidth: 1.5});
        window.drawLandmarks(canvasCtx, results.rightHandLandmarks, {color: '#ef4444', lineWidth: 1, radius: 1.5});
    }
    canvasCtx.restore();

    if (isRecording) {
        const frameLandmarks = extractLandmarks(results);
        recordedSequence.push(frameLandmarks);
        frameCounter.innerText = `Frames: ${recordedSequence.length}`;
    }
}

function extractLandmarks(results) {
    let pose = Array(33).fill().map(() => ({x: 0, y: 0, z: 0, visibility: 0}));
    if (results.poseLandmarks) {
        pose = results.poseLandmarks;
    }

    const cx = (pose[11].x + pose[12].x) / 2;
    const cy = (pose[11].y + pose[12].y) / 2;

    const poseFlat = pose.flatMap(lm => [lm.x - cx, lm.y - cy, lm.z, lm.visibility || 0]);
    
    let lhFlat = Array(21 * 3).fill(0);
    if (results.leftHandLandmarks) {
        lhFlat = results.leftHandLandmarks.flatMap(lm => [lm.x - cx, lm.y - cy, lm.z]);
    }
    
    let rhFlat = Array(21 * 3).fill(0);
    if (results.rightHandLandmarks) {
        rhFlat = results.rightHandLandmarks.flatMap(lm => [lm.x - cx, lm.y - cy, lm.z]);
    }

    return [...poseFlat, ...lhFlat, ...rhFlat];
}

// Camera Setup
const camera = new Camera(videoElement, {
    onFrame: async () => {
        await holistic.send({image: videoElement});
    },
    width: 1280,
    height: 720
});
camera.start();

// Recording Controls
btnStartRecord.onclick = () => {
    isRecording = true;
    recordedSequence = [];
    btnStartRecord.style.display = 'none';
    btnStopRecord.style.display = 'flex';
    btnStopRecord.disabled = false;
    btnStopRecord.classList.add('recording');
    liveIndicator.classList.replace('status-live', 'status-rec');
    liveIndicator.innerText = 'RECORDING';
    
    setCameraState(true);

    startTime = Date.now();
    timerInterval = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        const mins = String(Math.floor(elapsed / 60)).padStart(2, '0');
        const secs = String(elapsed % 60).padStart(2, '0');
        recordingTime.innerText = `${mins}:${secs}`;
    }, 1000);
};

btnStopRecord.onclick = () => {
    isRecording = false;
    btnStopRecord.style.display = 'none';
    btnStartRecord.style.display = 'flex';
    btnStartRecord.innerText = 'Grabar otra';
    btnStopRecord.classList.remove('recording');
    liveIndicator.classList.replace('status-rec', 'status-live');
    liveIndicator.innerText = 'IDLE';
    clearInterval(timerInterval);
    
    setCameraState(false);

    if (recordedSequence.length > 0) {
        showPreview();
    }
};

let replayFrame = 0;
let replayInterval = null;

function showPreview() {
    previewOverlay.classList.add('active');
    replayFrame = 0;
    
    if (replayInterval) clearInterval(replayInterval);
    
    replayCanvas.width = 400;
    replayCanvas.height = 400;
    
    replayInterval = setInterval(() => {
        if (recordedSequence.length === 0) return;
        
        const frame = recordedSequence[replayFrame];
        drawNormalizedLandmarks(replayCtx, frame, 400, 400);
        
        replayFrame = (replayFrame + 1) % recordedSequence.length;
    }, 40);
}

function drawNormalizedLandmarks(ctx, vector, w, h) {
    if (!ctx || !vector) return;
    ctx.clearRect(0, 0, w, h);
    
    const scale = Math.min(w, h) * 0.7;
    const ox = w / 2;
    const oy = h / 2;

    const pose = [];
    for (let i = 0; i < 33; i++) {
        pose.push({
            x: vector[i*4] * scale + ox,
            y: vector[i*4 + 1] * scale + oy,
            v: vector[i*4 + 3]
        });
    }

    const lh = [];
    for (let i = 0; i < 21; i++) {
        lh.push({
            x: vector[132 + i*3] * scale + ox,
            y: vector[132 + i*3 + 1] * scale + oy
        });
    }

    const rh = [];
    for (let i = 0; i < 21; i++) {
        rh.push({
            x: vector[195 + i*3] * scale + ox,
            y: vector[195 + i*3 + 1] * scale + oy
        });
    }

    // Draw Pose
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 1;
    POSE_CONNECTIONS.forEach(([a, b]) => {
        if (pose[a].v > 0.5 && pose[b].v > 0.5) {
            ctx.beginPath();
            ctx.moveTo(pose[a].x, pose[a].y);
            ctx.lineTo(pose[b].x, pose[b].y);
            ctx.stroke();
        }
    });
    
    pose.forEach(p => {
        if (p.v > 0.5) {
            ctx.fillStyle = '#6366f1';
            ctx.beginPath();
            ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
            ctx.fill();
        }
    });

    const drawHand = (pts, color, lineColor) => {
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 2;
        HAND_CONNECTIONS.forEach(([a, b]) => {
            ctx.beginPath();
            ctx.moveTo(pts[a].x, pts[a].y);
            ctx.lineTo(pts[b].x, pts[b].y);
            ctx.stroke();
        });
        pts.forEach(p => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
            ctx.fill();
        });
    };

    drawHand(lh, '#22c55e', 'rgba(34, 197, 94, 0.4)');
    drawHand(rh, '#ef4444', 'rgba(239, 68, 68, 0.4)');
}

btnRetry.onclick = () => {
    previewOverlay.classList.remove('active');
    clearInterval(replayInterval);
    setCameraState(true);
};

btnApprove.onclick = async () => {
    btnApprove.disabled = true;
    btnApprove.innerText = 'Enviando...';
    
    // Toast de carga persistente
    const loadingToast = showToast('Subiendo captura...', 'loading', -1);
    
    try {
        const response = await fetch('/api/predict', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                landmarks: recordedSequence,
                timestamp: Date.now(),
                target_sign: targetSigns[currentTargetIndex].name
            })
        });

        if (response.status === 429) {
            showStatus('Límite de velocidad: Demasiadas capturas. Intenta en una hora.', 'warning');
            return;
        }

        if (response.ok) {
            const result = await response.json();
            
            if (result.status === 'warning') {
                showStatus(result.message, 'warning');
            } else {
                showStatus(result.message, 'success');
                currentTargetIndex = (currentTargetIndex + 1) % targetSigns.length;
                updateTargetUI();
            }
            if (result.stats) updateStatsUI(result.stats);
        } else {
            showStatus('Error: La API respondió con error ' + response.status, 'error');
        }
    } catch (error) {
        showStatus('Error: No se pudo conectar con la API (/api)', 'error');
        console.error(error);
    } finally {
        btnApprove.disabled = false;
        btnApprove.innerText = 'Enviar a la API';
        previewOverlay.classList.remove('active');
        clearInterval(replayInterval);
        setCameraState(true);
        fetchCaptures();
        
        // Quitar toast de carga
        if (loadingToast) {
            loadingToast.classList.add('removing');
            setTimeout(() => loadingToast.remove(), 300);
        }
    }
};

async function fetchCaptures() {
    const container = document.getElementById('gallery-container');
    try {
        const res = await fetch('/api/captures');
        const captures = await res.json();
        renderGallery(captures);
    } catch (e) {
        console.error('Error fetching gallery:', e);
        container.innerHTML = '<p style="color: var(--danger);">Error al cargar la galería.</p>';
    }
}

function renderGallery(captures) {
    const container = document.getElementById('gallery-container');
    container.innerHTML = '';

    if (!captures || captures.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: var(--text-dim); padding: 2rem;">No hay capturas todavía.</p>';
        return;
    }

    const groups = {};
    captures.forEach(c => {
        if (!groups[c.target_sign]) groups[c.target_sign] = [];
        groups[c.target_sign].push(c);
    });

    Object.keys(groups).sort().forEach(sign => {
        const groupEl = document.createElement('div');
        groupEl.className = 'sign-group';
        groupEl.innerHTML = `<h3>${sign}</h3>`;

        const grid = document.createElement('div');
        grid.className = 'captures-grid';

        groups[sign].forEach(cap => {
            const item = document.createElement('div');
            item.className = 'capture-item';
            item.onclick = () => showFullScreenAnimation(cap);
            
            const canvas = document.createElement('canvas');
            canvas.className = 'capture-thumb';
            canvas.width = 140;
            canvas.height = 140;
            
            const date = new Date(Number(cap.timestamp));
            const timeStr = date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
            const dateStr = date.toLocaleDateString([], {day:'2-digit', month:'short'});
            
            const thumbContainer = document.createElement('div');
            thumbContainer.style.width = '100%';
            thumbContainer.style.position = 'relative';
            thumbContainer.appendChild(canvas);
            
            item.appendChild(thumbContainer);
            
            const timeRange = document.createElement('span');
            timeRange.className = 'capture-time';
            timeRange.innerText = `${dateStr}, ${timeStr}`;
            item.appendChild(timeRange);
            
            grid.appendChild(item);

            if (cap.landmarks && cap.landmarks.length > 0) {
                setTimeout(() => {
                    drawNormalizedLandmarks(canvas.getContext('2d'), cap.landmarks[0], 140, 140);
                }, 0);
            }
        });

        groupEl.appendChild(grid);
        container.appendChild(groupEl);
    });
}

function showFullScreenAnimation(capture) {
    modal.classList.add('active');
    modalTitle.innerText = capture.target_sign;
    const date = new Date(Number(capture.timestamp)).toLocaleString();
    modalSubtitle.innerText = `${date} • ${capture.landmarks.length} frames`;
    
    modalCanvas.width = 500;
    modalCanvas.height = 500;
    
    let frame = 0;
    if (modalReplayInterval) clearInterval(modalReplayInterval);
    
    modalReplayInterval = setInterval(() => {
        if (!capture.landmarks || capture.landmarks.length === 0) return;
        drawNormalizedLandmarks(modalCtx, capture.landmarks[frame], 500, 500);
        frame = (frame + 1) % capture.landmarks.length;
    }, 40);
}

btnCloseModal.onclick = btnCloseModalBottom.onclick = () => {
    modal.classList.remove('active');
    clearInterval(modalReplayInterval);
};

// Fermer modal en cliquant sur l'overlay
modal.onclick = (e) => {
    if (e.target === modal) {
        modal.classList.remove('active');
        clearInterval(modalReplayInterval);
    }
};

btnDownloadAll.onclick = () => {
    window.location.href = '/api/download';
};

document.getElementById('btn-refresh-gallery').onclick = fetchCaptures;
fetchCaptures();

// UI Feedback (Toasts)
function showToast(message, type = 'info', duration = 3000) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let icon = '';
    if (type === 'loading') icon = '<div class="spinner-small"></div>';
    else if (type === 'success') icon = '✅';
    else if (type === 'error') icon = '❌';
    else if (type === 'warning') icon = '⚠️';
    
    toast.innerHTML = `${icon} <span>${message}</span>`;
    container.appendChild(toast);
    
    if (duration !== -1) {
        setTimeout(() => {
            toast.classList.add('removing');
            setTimeout(() => toast.remove(), 300);
        }, duration);
    }
    return toast;
}

function showStatus(text, type) {
    // Keep the old function but make it use Toasts for UX consistency
    showToast(text, type);
    
    // Original UI box update (as fallback/backup)
    const apiStatusCard = document.getElementById('api-status-card');
    const apiStatusMessage = document.getElementById('api-status-message');
    if (!apiStatusCard || !apiStatusMessage) return;

    apiStatusCard.style.display = 'block';
    apiStatusMessage.innerText = text;
    
    let color = '#ef4444';
    if (type === 'success') color = '#22c55e';
    if (type === 'warning') color = '#f59e0b';

    apiStatusCard.style.color = color;
    apiStatusCard.style.borderColor = color;
    
    setTimeout(() => {
        apiStatusCard.style.display = 'none';
    }, 5000);
}
