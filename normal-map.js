const normalFile = document.querySelector('#normal-file');
const normalStrength = document.querySelector('#normal-strength');
const normalStrengthValue = document.querySelector('#normal-strength-value');
const normalFlipHeight = document.querySelector('#normal-flip-height');
const normalInvertY = document.querySelector('#normal-invert-y');
const normalTile = document.querySelector('#normal-tile');
const normalSource = document.querySelector('#normal-source');
const normalOutput = document.querySelector('#normal-output');
const materialOutput = document.querySelector('#material-output');
const mapType = document.querySelector('#normal-map-type');
const outputLabel = document.querySelector('#normal-output-label');
const normalDownload = document.querySelector('#normal-download');
const normalStatus = document.querySelector('#normal-status');
const storageStatus = document.querySelector('#normal-storage-status');
const lightingCanvas = document.querySelector('#lighting-canvas');
const settingsControls = document.querySelectorAll(
    '.normal-settings input:not([type="file"]), .lighting-map-options input, #normal-map-type, #normal-preview-filter, #lighting-zoom, #lighting-mode',
);
const sourceContext = normalSource.getContext('2d');
const outputContext = normalOutput.getContext('2d');
const materialContext = materialOutput.getContext('2d');
const maxTextureSize = 4096;
const materialChannels = { smoothness: 0, metallic: 1, ao: 2 };
const materialAdjustments = Object.keys(materialChannels).map((map) => {
    const parameter = map === 'ao' ? 'strength' : 'offset';
    return {
        level: document.querySelector(`#${map}-${parameter}`),
        output: document.querySelector(`#${map}-${parameter}-value`),
        invert: document.querySelector(`#${map}-invert`),
        isStrength: parameter === 'strength',
    };
});

let texture = null;
let loadRevision = 0;
let renderRequest = 0;
let settingsEdited = false;

function reportStorageError() {
    siteLanguage.setText(storageStatus, 'Could not save or restore this session in your browser.', '浏览器无法保存或恢复上次的编辑。');
    storageStatus.hidden = false;
}

function saveNormalSettings() {
    settingsEdited = true;
    const values = Object.fromEntries(Array.from(settingsControls, (control) => [
        control.id,
        control.type === 'checkbox' ? control.checked : control.value,
    ]));
    const lightPosition = normalLightingPreview.getLightPosition();
    const cameraPosition = normalLightingPreview.getCameraPosition();
    normalToolStorage.saveSettings({ values, lightPosition, cameraPosition }).catch(reportStorageError);
}

function stopQueuedRender() {
    if (renderRequest) {
        cancelAnimationFrame(renderRequest);
        renderRequest = 0;
    }
}

function textureCoordinate(coordinate, size, tiled) {
    if (coordinate >= 0 && coordinate < size) {
        return coordinate;
    }
    return tiled ? (coordinate % size + size) % size : Math.max(0, Math.min(size - 1, coordinate));
}

function estimateMaterialMaps(sourcePixels, tiled) {
    const { width, height, heights } = texture;
    const estimates = new Uint8ClampedArray(width * height * 3);

    for (let y = 0; y < height; y++) {
        const row = y * width;
        const above = textureCoordinate(y - 1, height, tiled) * width;
        const below = textureCoordinate(y + 1, height, tiled) * width;
        const farAbove = textureCoordinate(y - 3, height, tiled) * width;
        const farBelow = textureCoordinate(y + 3, height, tiled) * width;

        for (let x = 0; x < width; x++) {
            const index = row + x;
            const pixel = index * 4;
            const center = heights[index];
            const left = heights[row + textureCoordinate(x - 1, width, tiled)];
            const right = heights[row + textureCoordinate(x + 1, width, tiled)];
            const top = heights[above + x];
            const bottom = heights[below + x];
            const farLeft = heights[row + textureCoordinate(x - 3, width, tiled)];
            const farRight = heights[row + textureCoordinate(x + 3, width, tiled)];
            const contrast = Math.abs(left - right) + Math.abs(top - bottom);
            const red = sourcePixels[pixel];
            const green = sourcePixels[pixel + 1];
            const blue = sourcePixels[pixel + 2];
            const peak = Math.max(red, green, blue);
            const saturation = peak ? (peak - Math.min(red, green, blue)) / peak : 0;
            const nearCavity = Math.max(0, (left + right + top + bottom) / 4 - center);
            const farCavity = Math.max(0, (farLeft + farRight + heights[farAbove + x] + heights[farBelow + x]) / 4 - center);

            const estimate = index * 3;
            estimates[estimate] = 72 + 0.62 * center - 0.11 * contrast;
            // Favor bright, neutral colors without discarding midtones or tinted metals.
            estimates[estimate + 1] = center * center / 255 * (1 - 0.65 * saturation);
            estimates[estimate + 2] = 255 - Math.min(220, 2 * nearCavity + 1.5 * farCavity);
        }
    }

    texture.materialEstimates = estimates;
    texture.materialTiled = tiled;
}

function updateMaterialCanvas() {
    const { width, height, materialEstimates } = texture;
    const curves = materialAdjustments.map(({ level, invert, isStrength }) => {
        const amount = level.valueAsNumber;
        return Uint8Array.from({ length: 256 }, (_, value) => {
            const adjusted = isStrength ? 255 - (255 - value) * amount / 100 : value + amount * 255 / 100;
            const clamped = Math.min(255, Math.max(0, Math.round(adjusted)));
            return invert.checked ? 255 - clamped : clamped;
        });
    });

    const materialCanvas = document.createElement('canvas');
    materialCanvas.width = width;
    materialCanvas.height = height;
    const context = materialCanvas.getContext('2d');
    const image = texture.materialData ?? context.createImageData(width, height);
    const pixels = image.data;
    const [smoothness, metallic, ao] = curves;

    // Pack the adjusted grayscale maps into one RGB texture for WebGL.
    for (let index = 0, pixel = 0; index < materialEstimates.length; index += 3, pixel += 4) {
        pixels[pixel] = smoothness[materialEstimates[index]];
        pixels[pixel + 1] = metallic[materialEstimates[index + 1]];
        pixels[pixel + 2] = ao[materialEstimates[index + 2]];
        pixels[pixel + 3] = 255;
    }

    context.putImageData(image, 0, 0);
    texture.materialData = image;
    texture.materialCanvas = materialCanvas;
}

function updateMapPreview() {
    const isNormal = mapType.value === 'normal';
    const option = mapType.selectedOptions[0];
    const name = siteLanguage.englishText(option.firstChild);
    siteLanguage.setText(outputLabel, `${name} map`, `${option.dataset.zh}贴图`);
    normalOutput.hidden = !texture || !isNormal;
    materialOutput.hidden = !texture || isNormal;
    if (!texture || isNormal) {
        return;
    }

    const { width, height, materialData } = texture;
    const channel = materialChannels[mapType.value];
    if (materialOutput.width !== width || materialOutput.height !== height) {
        materialOutput.width = width;
        materialOutput.height = height;
    }
    const preview = texture.materialPreview ?? materialContext.createImageData(width, height);
    const pixels = preview.data;
    for (let pixel = 0; pixel < pixels.length; pixel += 4) {
        const value = materialData.data[pixel + channel];
        pixels[pixel] = pixels[pixel + 1] = pixels[pixel + 2] = value;
        pixels[pixel + 3] = 255;
    }
    texture.materialPreview = preview;
    materialContext.putImageData(preview, 0, 0);
}

function renderNormalMap(strength, verticalStrength, tiled) {
    const { width, height, heights, normalPixels } = texture;
    const pixels = normalPixels.data;

    for (let y = 0; y < height; y++) {
        const row = y * width;
        const above = (y > 0 ? y - 1 : tiled ? height - 1 : 0) * width;
        const below = (y < height - 1 ? y + 1 : tiled ? 0 : height - 1) * width;

        for (let x = 0; x < width; x++) {
            const left = x > 0 ? x - 1 : tiled ? width - 1 : 0;
            const right = x < width - 1 ? x + 1 : tiled ? 0 : width - 1;
            const normalX = (heights[row + left] - heights[row + right]) * strength;
            // Texture rows increase downwards, while the normal map's Y+ points up.
            const normalY = (heights[below + x] - heights[above + x]) * verticalStrength;
            const scale = 127.5 / Math.sqrt(normalX * normalX + normalY * normalY + 1);
            const pixel = (row + x) * 4;

            pixels[pixel] = 127.5 + normalX * scale;
            pixels[pixel + 1] = 127.5 + normalY * scale;
            pixels[pixel + 2] = 127.5 + scale;
            pixels[pixel + 3] = 255;
        }
    }

    outputContext.putImageData(normalPixels, 0, 0);
}

function renderTexture(sourcePixels) {
    const { width, height } = texture;
    const tiled = normalTile.checked;
    // Reversing the height gradient flips both tangent axes without changing the DirectX convention.
    const strength = (normalFlipHeight.checked ? -1 : 1) * normalStrength.valueAsNumber / 510;
    const verticalStrength = normalInvertY.checked ? -strength : strength;
    const normalSettings = `${tiled}:${strength}:${verticalStrength}`;
    if (texture.normalSettings !== normalSettings) {
        renderNormalMap(strength, verticalStrength, tiled);
        texture.normalSettings = normalSettings;
    }

    const estimatesChanged = !texture.materialEstimates || texture.materialTiled !== tiled;
    if (estimatesChanged) {
        estimateMaterialMaps(sourcePixels ?? sourceContext.getImageData(0, 0, width, height).data, tiled);
    }

    const materialSettings = materialAdjustments.map(({ level, invert }) => `${level.value}:${invert.checked}`).join(',');
    if (estimatesChanged || texture.materialSettings !== materialSettings) {
        updateMaterialCanvas();
        texture.materialSettings = materialSettings;
        updateMapPreview();
    }
    normalLightingPreview.setTextures(normalSource, normalOutput, normalInvertY.checked, texture.materialCanvas);
}

function queueRender() {
    if (!texture || renderRequest) {
        return;
    }

    renderRequest = requestAnimationFrame(() => {
        renderRequest = 0;
        renderTexture();
    });
}

async function loadNormalTexture(file, remember = true) {
    if (!file) {
        return;
    }

    const revision = ++loadRevision;
    stopQueuedRender();
    texture = null;
    normalLightingPreview.setTextures(null, null, false);
    normalSource.hidden = true;
    normalOutput.hidden = true;
    materialOutput.hidden = true;
    normalDownload.disabled = true;
    siteLanguage.setText(normalStatus, 'Loading texture…', '正在载入纹理…');

    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        if (revision !== loadRevision) {
            return;
        }

        const { naturalWidth: width, naturalHeight: height } = image;
        if (width > maxTextureSize || height > maxTextureSize) {
            siteLanguage.setText(normalStatus, 'Choose a texture no larger than 4096 × 4096 pixels.', '请选择不超过 4096 × 4096 像素的纹理。');
            return;
        }

        normalSource.width = normalOutput.width = width;
        normalSource.height = normalOutput.height = height;
        sourceContext.drawImage(image, 0, 0);
        const sourcePixels = sourceContext.getImageData(0, 0, width, height).data;
        const heights = new Uint8Array(width * height);

        for (let index = 0; index < heights.length; index++) {
            const pixel = index * 4;
            const luminance = sourcePixels[pixel] * 0.2126 + sourcePixels[pixel + 1] * 0.7152 + sourcePixels[pixel + 2] * 0.0722;
            heights[index] = Math.round(luminance * sourcePixels[pixel + 3] / 255);
        }

        texture = {
            width,
            height,
            heights,
            normalPixels: outputContext.createImageData(width, height),
            name: file.name.replace(/\.[^.]*$/, '') || 'texture',
        };
        renderTexture(sourcePixels);
        document.querySelector('#normal-file-name').textContent = file.name;
        normalSource.hidden = false;
        normalDownload.disabled = false;
        siteLanguage.setText(normalStatus, `${width} × ${height} px`, `${width} × ${height} 像素`);
        if (remember) {
            normalToolStorage.saveTexture(file).catch(reportStorageError);
        }
    } catch {
        if (revision === loadRevision) {
            texture = null;
            normalOutput.hidden = true;
            materialOutput.hidden = true;
            siteLanguage.setText(normalStatus, 'Could not open that texture. Try a PNG, JPEG, or WebP image.', '无法打开该纹理，请尝试 PNG、JPEG 或 WebP 图片。');
        }
    } finally {
        URL.revokeObjectURL(url);
    }
}

normalFile.addEventListener('change', () => loadNormalTexture(normalFile.files[0]));

function showAdjustmentValues() {
    normalStrengthValue.value = Number(normalStrength.value).toFixed(1);
    for (const { level, output, isStrength } of materialAdjustments) {
        const prefix = !isStrength && level.valueAsNumber > 0 ? '+' : '';
        output.value = `${prefix}${level.value}%`;
    }
}

function adjustMap() {
    showAdjustmentValues();
    queueRender();
}

normalStrength.addEventListener('input', adjustMap);
normalFlipHeight.addEventListener('change', queueRender);
normalInvertY.addEventListener('change', queueRender);
normalTile.addEventListener('change', queueRender);
for (const { level, invert } of materialAdjustments) {
    level.addEventListener('input', adjustMap);
    invert.addEventListener('change', queueRender);
}
mapType.addEventListener('change', updateMapPreview);

for (const control of settingsControls) {
    control.addEventListener('change', saveNormalSettings);
}
lightingCanvas.addEventListener('lightingpositionchange', saveNormalSettings);
lightingCanvas.addEventListener('lightingcamerachange', saveNormalSettings);

normalToolStorage.load().then(({ file, settings }) => {
    if (settings && !settingsEdited) {
        for (const control of settingsControls) {
            const value = settings.values[control.id];
            if (control.type === 'checkbox' && typeof value === 'boolean') {
                control.checked = value;
            } else if (typeof value === 'string' && (control.tagName !== 'SELECT' || Array.from(control.options).some((option) => option.value === value))) {
                control.value = value;
            }
        }
        showAdjustmentValues();
        if (settings.lightPosition) {
            normalLightingPreview.setLightPosition(settings.lightPosition);
        }
        if (settings.cameraPosition) {
            normalLightingPreview.setCameraPosition(settings.cameraPosition);
        }
        updateMapPreview();
    }

    if (file && loadRevision === 0) {
        const restored = new DataTransfer();
        restored.items.add(file);
        normalFile.files = restored.files;
        return loadNormalTexture(file, false);
    }
}).catch(reportStorageError);

normalDownload.addEventListener('click', () => {
    if (!texture) {
        return;
    }

    if (renderRequest) {
        stopQueuedRender();
        renderTexture();
    }

    const exporting = texture;
    const selectedMap = mapType.value;
    const output = selectedMap === 'normal' ? normalOutput : materialOutput;
    output.toBlob((blob) => {
        if (texture !== exporting) {
            return;
        }
        if (!blob) {
            siteLanguage.setText(normalStatus, 'Could not export the map. Try a smaller texture.', '无法导出贴图，请尝试较小的纹理。');
            return;
        }

        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${exporting.name}-${selectedMap}.png`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
});
