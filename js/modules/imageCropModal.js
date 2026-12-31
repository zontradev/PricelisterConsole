/**
 * Reusable Image Crop, Zoom, Rotate & Position Modal
 * Supports:
 * - mode: 'logo'   -> 1:1 square output (512 x 512)
 * - mode: 'banner' -> 16:5 wide output  (1600 x 500)
 *
 * Allows dragging to reposition, zooming (slider / wheel / buttons),
 * rotating (-90 / +90 deg), and toggling between Fill (crop) and Fit modes.
 */

export function openImageCropModal({
    file = null,
    src = '',
    mode = 'logo',
    title = '',
    onConfirm = null
} = {}) {
    const isBanner = mode === 'banner';
    const aspectW = isBanner ? 16 : 1;
    const aspectH = isBanner ? 5 : 1;
    const outW = isBanner ? 1600 : 512;
    const outH = isBanner ? 500 : 512;
    const modalTitle = title || (isBanner ? 'Adjust Workspace Banner' : 'Adjust Workspace Logo');

    const loadSrc = () => new Promise((resolve, reject) => {
        if (src) return resolve(src);
        if (!file) return reject(new Error('No image selected.'));
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target?.result || '');
        reader.onerror = () => reject(new Error('Could not read the selected image.'));
        reader.readAsDataURL(file);
    });

    loadSrc().then((dataUrl) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => mountModal(img);
        img.onerror = () => {
            if (typeof window?.showAlert?.error === 'function') {
                window.showAlert.error('Could not open this image for editing.');
            }
        };
        img.src = dataUrl;
    }).catch(() => {});

    function mountModal(img) {
        const existing = document.getElementById('pl-image-crop-overlay');
        if (existing) existing.remove();

        const state = {
            zoom: 1,
            rotation: 0, // degrees: 0, 90, 180, 270
            fitMode: 'fill', // 'fill' | 'fit'
            bgColor: isBanner ? '#18181b' : '#ffffff', // '#ffffff' | '#F4F5F6' | '#18181b' | 'transparent'
            offsetX: 0, // normalized in preview px relative to center
            offsetY: 0,
            dragging: false,
            dragStartX: 0,
            dragStartY: 0,
            startOffsetX: 0,
            startOffsetY: 0
        };

        const overlay = document.createElement('div');
        overlay.id = 'pl-image-crop-overlay';
        overlay.style.cssText = [
            'position:fixed',
            'inset:0',
            'z-index:100040',
            'background:rgba(15,23,42,0.42)',
            'backdrop-filter:blur(8px)',
            '-webkit-backdrop-filter:blur(8px)',
            'display:flex',
            'align-items:center',
            'justify-content:center',
            'padding:1.25rem'
        ].join(';');

        const previewMaxW = isBanner ? 620 : 320;
        const previewH = isBanner ? Math.round((previewMaxW * aspectH) / aspectW) : 320;

        overlay.innerHTML = `
            <style>
                #pl-image-crop-dialog {
                    width: min(${isBanner ? '700px' : '500px'}, 96vw);
                    max-height: 92dvh;
                    overflow-y: auto;
                    background: #ffffff;
                    border: 1px solid #e4e6e9;
                    border-radius: 18px;
                    box-shadow: 0 24px 64px rgba(15, 23, 42, 0.2);
                    color: #09090b;
                    display: flex;
                    flex-direction: column;
                }
                .pl-crop-hdr {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 1rem;
                    padding: 1.1rem 1.35rem;
                    border-bottom: 1px solid #e4e6e9;
                }
                .pl-crop-close {
                    width: 34px;
                    height: 34px;
                    border-radius: 10px;
                    border: 1px solid #e4e6e9;
                    background: #F4F5F6;
                    color: #09090b;
                    font-size: 1.15rem;
                    line-height: 1;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                }
                .pl-crop-close:hover {
                    background: #e9ecef;
                    border-color: #cbd5e1;
                }
                .pl-crop-stage-wrap {
                    padding: 1.25rem 1.35rem 0.9rem;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 0.55rem;
                    background: #fafafa;
                    border-bottom: 1px solid #eef0f3;
                }
                .pl-crop-stage {
                    position: relative;
                    width: ${previewMaxW}px;
                    max-width: 100%;
                    height: ${previewH}px;
                    border-radius: ${isBanner ? '14px' : '16px'};
                    border: 1px solid #cbd5e1;
                    overflow: hidden;
                    cursor: grab;
                    touch-action: none;
                    user-select: none;
                    background-image:
                        linear-gradient(45deg, #e9ecef 25%, transparent 25%),
                        linear-gradient(-45deg, #e9ecef 25%, transparent 25%),
                        linear-gradient(45deg, transparent 75%, #e9ecef 75%),
                        linear-gradient(-45deg, transparent 75%, #e9ecef 75%);
                    background-size: 16px 16px;
                    background-position: 0 0, 0 8px, 8px -8px, -8px 0;
                    background-color: #ffffff;
                }
                .pl-crop-stage.dragging {
                    cursor: grabbing;
                }
                .pl-crop-canvas {
                    width: 100%;
                    height: 100%;
                    display: block;
                }
                .pl-crop-guide {
                    position: absolute;
                    inset: 0;
                    pointer-events: none;
                    border: 1px solid rgba(255,255,255,0.45);
                    border-radius: inherit;
                    box-shadow: inset 0 0 0 1px rgba(15,23,42,0.12);
                }
                .pl-crop-controls {
                    padding: 1.1rem 1.35rem;
                    display: flex;
                    flex-direction: column;
                    gap: 0.95rem;
                }
                .pl-crop-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 0.75rem;
                    flex-wrap: wrap;
                }
                .pl-crop-seg {
                    display: inline-flex;
                    padding: 3px;
                    border-radius: 10px;
                    background: #F4F5F6;
                    border: 1px solid #e4e6e9;
                    gap: 2px;
                }
                .pl-crop-seg-btn {
                    border: 1px solid transparent;
                    background: transparent;
                    color: #475569;
                    font-size: 0.78rem;
                    font-weight: 700;
                    padding: 0.38rem 0.75rem;
                    border-radius: 7px;
                    cursor: pointer;
                }
                .pl-crop-seg-btn.active {
                    background: #ffffff;
                    color: #09090b;
                    border-color: #d4d6d9;
                    box-shadow: 0 1px 2px rgba(15,23,42,0.06);
                }
                .pl-crop-tool-btn {
                    border: 1px solid #e4e6e9;
                    background: #F4F5F6;
                    color: #09090b;
                    font-size: 0.78rem;
                    font-weight: 700;
                    padding: 0.38rem 0.72rem;
                    border-radius: 8px;
                    cursor: pointer;
                }
                .pl-crop-tool-btn:hover {
                    background: #ebedf0;
                    border-color: #cbd5e1;
                }
                .pl-crop-swatch {
                    width: 24px;
                    height: 24px;
                    border-radius: 7px;
                    border: 1.5px solid #cbd5e1;
                    cursor: pointer;
                    padding: 0;
                    box-sizing: border-box;
                }
                .pl-crop-swatch.active {
                    border-color: #09090b;
                    box-shadow: 0 0 0 2px #F4F5F6, 0 0 0 3.5px #64748b;
                }
                .pl-crop-ftr {
                    display: flex;
                    align-items: center;
                    justify-content: flex-end;
                    gap: 0.6rem;
                    padding: 0.95rem 1.35rem 1.15rem;
                    border-top: 1px solid #e4e6e9;
                    background: #ffffff;
                }
                .pl-crop-apply {
                    border: 1px solid #cbd5e1;
                    background: #F4F5F6;
                    color: #09090b;
                    font-size: 0.84rem;
                    font-weight: 800;
                    padding: 0.55rem 1.15rem;
                    border-radius: 10px;
                    cursor: pointer;
                }
                .pl-crop-apply:hover {
                    background: #e9ecef;
                    border-color: #94a3b8;
                }
            </style>
            <div id="pl-image-crop-dialog" role="dialog" aria-modal="true" aria-label="${modalTitle}">
                <div class="pl-crop-hdr">
                    <div>
                        <h3 style="margin:0; font-size:1.05rem; font-weight:800; color:#09090b;">${modalTitle}</h3>
                        <p style="margin:2px 0 0; font-size:0.78rem; color:#64748b;">
                            ${isBanner ? 'Drag to choose the wide banner area (16:5 ratio).' : 'Drag to position your image inside the 1:1 square logo frame.'}
                        </p>
                    </div>
                    <button type="button" class="pl-crop-close" id="pl-crop-close" aria-label="Close">&times;</button>
                </div>

                <div class="pl-crop-stage-wrap">
                    <div class="pl-crop-stage" id="pl-crop-stage">
                        <canvas class="pl-crop-canvas" id="pl-crop-canvas" width="${previewMaxW}" height="${previewH}"></canvas>
                        <div class="pl-crop-guide"></div>
                    </div>
                    <span style="font-size:0.72rem; font-weight:600; color:#64748b;">
                        Drag to move · Scroll to zoom · Output ${outW} × ${outH} px
                    </span>
                </div>

                <div class="pl-crop-controls">
                    <div class="pl-crop-row">
                        <span style="font-size:0.76rem; font-weight:700; color:#475569;">Zoom</span>
                        <div style="display:flex; align-items:center; gap:0.5rem; flex:1; max-width:340px;">
                            <button type="button" class="pl-crop-tool-btn" id="pl-crop-zoom-out" style="padding:0.25rem 0.58rem;">−</button>
                            <input type="range" id="pl-crop-zoom" min="1" max="3" step="0.02" value="1" style="flex:1; accent-color:#334155;">
                            <button type="button" class="pl-crop-tool-btn" id="pl-crop-zoom-in" style="padding:0.25rem 0.58rem;">+</button>
                            <span id="pl-crop-zoom-val" style="font-size:0.76rem; font-weight:700; color:#09090b; min-width:38px; text-align:right;">100%</span>
                        </div>
                    </div>

                    <div class="pl-crop-row">
                        <div class="pl-crop-seg" role="group" aria-label="Image Fit Mode">
                            <button type="button" class="pl-crop-seg-btn active" data-fit="fill">Fill and Crop</button>
                            <button type="button" class="pl-crop-seg-btn" data-fit="fit">Fit Whole Image</button>
                        </div>

                        <div style="display:flex; align-items:center; gap:0.4rem;">
                            <button type="button" class="pl-crop-tool-btn" id="pl-crop-rot-l">Rotate Left</button>
                            <button type="button" class="pl-crop-tool-btn" id="pl-crop-rot-r">Rotate Right</button>
                            <button type="button" class="pl-crop-tool-btn" id="pl-crop-reset">Reset</button>
                        </div>
                    </div>

                    <div class="pl-crop-row" id="pl-crop-bg-row" style="display:none;">
                        <span style="font-size:0.76rem; font-weight:700; color:#475569;">Background Fill</span>
                        <div style="display:flex; align-items:center; gap:0.45rem;">
                            <button type="button" class="pl-crop-swatch ${state.bgColor === '#ffffff' ? 'active' : ''}" data-bg="#ffffff" title="White" style="background:#ffffff;"></button>
                            <button type="button" class="pl-crop-swatch ${state.bgColor === '#F4F5F6' ? 'active' : ''}" data-bg="#F4F5F6" title="Platinum" style="background:#F4F5F6;"></button>
                            <button type="button" class="pl-crop-swatch ${state.bgColor === '#18181b' ? 'active' : ''}" data-bg="#18181b" title="Charcoal" style="background:#18181b;"></button>
                            ${!isBanner ? `<button type="button" class="pl-crop-swatch ${state.bgColor === 'transparent' ? 'active' : ''}" data-bg="transparent" title="Transparent" style="background:repeating-conic-gradient(#d4d6d9 0% 25%, #ffffff 0% 50%) 50% / 10px 10px;"></button>` : ''}
                        </div>
                    </div>
                </div>

                <div class="pl-crop-ftr">
                    <button type="button" class="pl-crop-tool-btn" id="pl-crop-cancel" style="padding:0.55rem 1rem; font-size:0.84rem;">Cancel</button>
                    <button type="button" class="pl-crop-apply" id="pl-crop-apply">${isBanner ? 'Apply Banner' : 'Apply Logo'}</button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const stage = overlay.querySelector('#pl-crop-stage');
        const canvas = overlay.querySelector('#pl-crop-canvas');
        const ctx = canvas.getContext('2d');
        const zoomInput = overlay.querySelector('#pl-crop-zoom');
        const zoomVal = overlay.querySelector('#pl-crop-zoom-val');
        const bgRow = overlay.querySelector('#pl-crop-bg-row');

        const drawToContext = (targetCtx, targetW, targetH, scaleFactor = 1) => {
            targetCtx.clearRect(0, 0, targetW, targetH);
            if (state.bgColor && state.bgColor !== 'transparent') {
                targetCtx.fillStyle = state.bgColor;
                targetCtx.fillRect(0, 0, targetW, targetH);
            }

            const isQuarterTurn = Math.abs(state.rotation % 180) === 90;
            const natW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
            const natH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;

            const baseScale = state.fitMode === 'cover' || state.fitMode === 'fill'
                ? Math.max(targetW / natW, targetH / natH)
                : Math.min(targetW / natW, targetH / natH);

            const drawScale = baseScale * state.zoom;
            const ox = state.offsetX * scaleFactor;
            const oy = state.offsetY * scaleFactor;

            targetCtx.save();
            targetCtx.translate(targetW / 2 + ox, targetH / 2 + oy);
            targetCtx.rotate((state.rotation * Math.PI) / 180);
            targetCtx.scale(drawScale, drawScale);
            targetCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
            targetCtx.restore();
        };

        const renderPreview = () => {
            const rect = stage.getBoundingClientRect();
            const w = Math.max(1, Math.round(rect.width || previewMaxW));
            const h = Math.max(1, Math.round(rect.height || previewH));
            if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
            }
            drawToContext(ctx, w, h, 1);
            if (zoomVal) zoomVal.textContent = `${Math.round(state.zoom * 100)}%`;
            if (zoomInput) zoomInput.value = String(state.zoom);
        };

        const setZoom = (next) => {
            state.zoom = Math.max(1, Math.min(3, Number(next.toFixed(2))));
            renderPreview();
        };

        // Drag to reposition
        stage.addEventListener('pointerdown', (e) => {
            state.dragging = true;
            state.dragStartX = e.clientX;
            state.dragStartY = e.clientY;
            state.startOffsetX = state.offsetX;
            state.startOffsetY = state.offsetY;
            stage.classList.add('dragging');
            stage.setPointerCapture?.(e.pointerId);
        });
        stage.addEventListener('pointermove', (e) => {
            if (!state.dragging) return;
            state.offsetX = state.startOffsetX + (e.clientX - state.dragStartX);
            state.offsetY = state.startOffsetY + (e.clientY - state.dragStartY);
            renderPreview();
        });
        const stopDrag = () => {
            state.dragging = false;
            stage.classList.remove('dragging');
        };
        stage.addEventListener('pointerup', stopDrag);
        stage.addEventListener('pointercancel', stopDrag);

        // Wheel zoom
        stage.addEventListener('wheel', (e) => {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.1 : -0.1;
            setZoom(state.zoom + delta);
        }, { passive: false });

        zoomInput?.addEventListener('input', (e) => setZoom(parseFloat(e.target.value) || 1));
        overlay.querySelector('#pl-crop-zoom-in')?.addEventListener('click', () => setZoom(state.zoom + 0.15));
        overlay.querySelector('#pl-crop-zoom-out')?.addEventListener('click', () => setZoom(state.zoom - 0.15));

        overlay.querySelector('#pl-crop-rot-l')?.addEventListener('click', () => {
            state.rotation = (state.rotation - 90 + 360) % 360;
            state.offsetX = 0;
            state.offsetY = 0;
            renderPreview();
        });
        overlay.querySelector('#pl-crop-rot-r')?.addEventListener('click', () => {
            state.rotation = (state.rotation + 90) % 360;
            state.offsetX = 0;
            state.offsetY = 0;
            renderPreview();
        });
        overlay.querySelector('#pl-crop-reset')?.addEventListener('click', () => {
            state.zoom = 1;
            state.rotation = 0;
            state.offsetX = 0;
            state.offsetY = 0;
            renderPreview();
        });

        overlay.querySelectorAll('.pl-crop-seg-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.fitMode = btn.getAttribute('data-fit') || 'fill';
                overlay.querySelectorAll('.pl-crop-seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
                if (bgRow) bgRow.style.display = state.fitMode === 'fit' ? 'flex' : 'none';
                state.offsetX = 0;
                state.offsetY = 0;
                renderPreview();
            });
        });

        overlay.querySelectorAll('.pl-crop-swatch').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.bgColor = btn.getAttribute('data-bg') || '#ffffff';
                overlay.querySelectorAll('.pl-crop-swatch').forEach((b) => b.classList.toggle('active', b === btn));
                renderPreview();
            });
        });

        const close = () => overlay.remove();
        overlay.querySelector('#pl-crop-close')?.addEventListener('click', close);
        overlay.querySelector('#pl-crop-cancel')?.addEventListener('click', close);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) close();
        });

        overlay.querySelector('#pl-crop-apply')?.addEventListener('click', () => {
            const outCanvas = document.createElement('canvas');
            outCanvas.width = outW;
            outCanvas.height = outH;
            const outCtx = outCanvas.getContext('2d');
            const previewW = Math.max(1, canvas.width || previewMaxW);
            const scaleFactor = outW / previewW;
            drawToContext(outCtx, outW, outH, scaleFactor);

            const mime = (!isBanner && state.bgColor === 'transparent') ? 'image/png' : 'image/jpeg';
            const ext = mime === 'image/png' ? 'png' : 'jpg';
            const fileName = isBanner ? `workspace-banner.${ext}` : `workspace-logo.${ext}`;
            const dataUrl = outCanvas.toDataURL(mime, 0.92);

            outCanvas.toBlob((blob) => {
                const croppedFile = blob ? new File([blob], fileName, { type: mime }) : file;
                close();
                if (typeof onConfirm === 'function') {
                    onConfirm({ file: croppedFile, dataUrl });
                }
            }, mime, 0.92);
        });

        requestAnimationFrame(renderPreview);
    }
}
