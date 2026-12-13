const normalLightingPreview = (() => {
    const canvas = document.querySelector('#lighting-canvas');
    const preview = document.querySelector('#lighting-preview');
    const empty = document.querySelector('#lighting-empty');
    const marker = document.querySelector('#lighting-marker');
    const filter = document.querySelector('#normal-preview-filter');
    const zoom = document.querySelector('#lighting-zoom');
    const interactionMode = document.querySelector('#lighting-mode');
    const resetView = document.querySelector('#lighting-reset-view');
    const controls = {
        color: document.querySelector('#lighting-color'),
        intensity: document.querySelector('#lighting-intensity'),
        height: document.querySelector('#lighting-height'),
        ambient: document.querySelector('#lighting-ambient'),
        roughness: document.querySelector('#lighting-roughness'),
        metallic: document.querySelector('#lighting-metallic'),
    };
    const maps = {
        albedo: document.querySelector('#lighting-apply-albedo'),
        normal: document.querySelector('#lighting-apply-normal'),
        smoothness: document.querySelector('#lighting-apply-smoothness'),
        metallic: document.querySelector('#lighting-apply-metallic'),
        ao: document.querySelector('#lighting-apply-ao'),
    };

    let lightPosition = [0.63, 0.32];
    let cameraPosition = [0, 0];
    let source = null;
    let normals = null;
    let material = null;
    let invertGreen = false;
    let uploadedSource = null;
    let uploadedMaterial = null;
    let normalsDirty = false;
    let renderRequest = 0;
    let drag = null;

    const gl = canvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: false,
        antialias: false,
    });

    function setLightPosition([x, y]) {
        lightPosition = [x, y];
        requestRender();
    }

    function setCameraPosition([x, y]) {
        cameraPosition = [x, y];
        requestRender();
    }

    const getLightPosition = () => [...lightPosition];
    const getCameraPosition = () => [...cameraPosition];
    const previewApi = { getLightPosition, setLightPosition, getCameraPosition, setCameraPosition };
    const zoomScale = () => zoom.valueAsNumber / 100;

    const vertexSource = `
        attribute vec2 a_position;
        varying vec2 v_uv;

        void main() {
            v_uv = a_position * 0.5 + 0.5;
            gl_Position = vec4(a_position, 0.0, 1.0);
        }
    `;

    const fragmentSource = `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif

        varying vec2 v_uv;
        uniform sampler2D u_albedo;
        uniform sampler2D u_normals;
        uniform sampler2D u_material;
        uniform vec2 u_viewSize;
        uniform vec2 u_planeSize;
        uniform vec2 u_camera;
        uniform vec2 u_light;
        uniform vec2 u_applyBase;
        uniform vec3 u_applyMaterial;
        uniform vec3 u_color;
        uniform float u_height;
        uniform float u_intensity;
        uniform float u_ambient;
        uniform float u_roughness;
        uniform float u_metallic;
        uniform float u_normalY;

        const float PI = 3.14159265;

        vec3 toLinear(vec3 color) {
            return mix(color / 12.92, pow((color + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), color));
        }

        vec3 toSrgb(vec3 color) {
            return mix(12.92 * color, 1.055 * pow(color, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), color));
        }

        float geometrySchlick(float cosine, float k) {
            return cosine / (cosine * (1.0 - k) + k);
        }

        void main() {
            vec2 point = (v_uv - 0.5) * u_viewSize + u_camera;
            vec2 uv = point / u_planeSize + 0.5;
            if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
                gl_FragColor = vec4(0.0);
                return;
            }

            vec4 albedo = texture2D(u_albedo, uv);
            vec3 baseColor = toLinear(mix(vec3(0.5), albedo.rgb, u_applyBase.x));
            vec3 normal = texture2D(u_normals, uv).rgb * 2.0 - 1.0;
            normal.y *= u_normalY;
            normal = normalize(mix(vec3(0.0, 0.0, 1.0), normal, u_applyBase.y));
            vec3 material = texture2D(u_material, uv).rgb;
            float roughness = mix(u_roughness, max(0.05, 1.0 - material.r), u_applyMaterial.r);
            float metallic = mix(u_metallic, material.g, u_applyMaterial.g);
            float occlusion = mix(1.0, material.b, u_applyMaterial.b);

            vec3 toLight = vec3(u_light - point, u_height);
            vec3 light = normalize(toLight);
            vec3 view = vec3(0.0, 0.0, 1.0);
            vec3 halfway = normalize(light + view);
            float nDotL = max(dot(normal, light), 0.0);
            float nDotV = max(dot(normal, view), 0.0);
            float nDotH = max(dot(normal, halfway), 0.0);
            float vDotH = max(dot(view, halfway), 0.0);

            float alpha = roughness * roughness;
            float alphaSquared = alpha * alpha;
            float denominator = nDotH * nDotH * (alphaSquared - 1.0) + 1.0;
            float distribution = alphaSquared / max(PI * denominator * denominator, 0.00001);
            float k = (roughness + 1.0) * (roughness + 1.0) * 0.125;
            float geometry = geometrySchlick(nDotL, k) * geometrySchlick(nDotV, k);
            vec3 f0 = mix(vec3(0.04), baseColor, metallic);
            vec3 fresnel = f0 + (1.0 - f0) * pow(1.0 - vDotH, 5.0);
            vec3 specular = distribution * geometry * fresnel / max(4.0 * nDotL * nDotV, 0.0001);
            vec3 diffuse = (1.0 - fresnel) * (1.0 - metallic) * baseColor / PI;

            float falloff = 1.0 / (1.0 + 3.0 * dot(toLight, toLight));
            // Approximate cavity shading on the flat preview plane while retaining specular highlights.
            vec3 direct = (diffuse * occlusion + specular) * toLinear(u_color) * u_intensity * falloff * nDotL;
            vec3 ambient = baseColor * u_ambient * (1.0 - 0.7 * metallic) * occlusion;
            gl_FragColor = vec4(toSrgb(clamp(direct + ambient, 0.0, 1.0)), albedo.a);
        }
    `;

    function compileShader(type, sourceCode) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, sourceCode);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            throw new Error(gl.getShaderInfoLog(shader));
        }
        return shader;
    }

    function createProgram() {
        const program = gl.createProgram();
        const vertexShader = compileShader(gl.VERTEX_SHADER, vertexSource);
        const fragmentShader = compileShader(gl.FRAGMENT_SHADER, fragmentSource);
        gl.attachShader(program, vertexShader);
        gl.attachShader(program, fragmentShader);
        gl.linkProgram(program);
        gl.deleteShader(vertexShader);
        gl.deleteShader(fragmentShader);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(program));
        }
        return program;
    }

    let program;
    try {
        if (!gl) {
            throw new Error('WebGL unavailable');
        }
        program = createProgram();
    } catch (error) {
        siteLanguage.setText(empty, 'The lighting preview requires WebGL.', '光照预览需要浏览器支持 WebGL。');
        console.warn('Lighting preview could not start.', error);
        return { ...previewApi, setTextures() {} };
    }

    const uniform = Object.fromEntries([
        'albedo', 'normals', 'material', 'viewSize', 'planeSize', 'camera', 'light',
        'applyBase', 'applyMaterial', 'color', 'height', 'intensity', 'ambient',
        'roughness', 'metallic', 'normalY',
    ].map((name) => [name, gl.getUniformLocation(program, `u_${name}`)]));
    const textureUnits = [gl.TEXTURE0, gl.TEXTURE1, gl.TEXTURE2];
    const textures = textureUnits.map((unit) => {
        const texture = gl.createTexture();
        gl.activeTexture(unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return texture;
    });

    const vertexBuffer = gl.createBuffer();
    const positionAttribute = gl.getAttribLocation(program, 'a_position');
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(positionAttribute, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(positionAttribute);
    gl.useProgram(program);
    gl.uniform1i(uniform.albedo, 0);
    gl.uniform1i(uniform.normals, 1);
    gl.uniform1i(uniform.material, 2);
    // Keep the material sampler complete even when no packed map has been supplied.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 255, 255]));
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);

    function draw() {
        const { clientWidth, clientHeight } = canvas;
        if (!clientWidth || !clientHeight) {
            return;
        }

        const pixelRatio = window.devicePixelRatio;
        const width = Math.round(clientWidth * pixelRatio);
        const height = Math.round(clientHeight * pixelRatio);
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        gl.viewport(0, 0, width, height);

        const sampling = filter.value === 'point' ? gl.NEAREST : gl.LINEAR;
        textures.forEach((texture, index) => {
            gl.activeTexture(textureUnits[index]);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, sampling);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, sampling);
            if (index === 0 && source !== uploadedSource) {
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
                uploadedSource = source;
            }
            if (index === 1 && normalsDirty) {
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, normals);
                normalsDirty = false;
            }
            if (index === 2 && material && material !== uploadedMaterial) {
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, material);
                uploadedMaterial = material;
            }
        });

        const shortSide = Math.min(width, height);
        const viewWidth = width / shortSide;
        const viewHeight = height / shortSide;
        const ratio = source.width / source.height;
        const planeHeight = Math.min(viewWidth / ratio, viewHeight) * 0.92;
        const scale = zoomScale();
        gl.uniform2f(uniform.viewSize, viewWidth / scale, viewHeight / scale);
        gl.uniform2f(uniform.planeSize, planeHeight * ratio, planeHeight);
        gl.uniform2f(uniform.camera, cameraPosition[0] * viewWidth, -cameraPosition[1] * viewHeight);
        gl.uniform2f(uniform.light, (lightPosition[0] - 0.5) * viewWidth, (0.5 - lightPosition[1]) * viewHeight);
        gl.uniform2f(uniform.applyBase, Number(maps.albedo.checked), Number(maps.normal.checked));
        gl.uniform3f(uniform.applyMaterial,
            Number(Boolean(material) && maps.smoothness.checked),
            Number(Boolean(material) && maps.metallic.checked),
            Number(Boolean(material) && maps.ao.checked));
        gl.uniform1f(uniform.normalY, invertGreen ? -1 : 1);
        const [markerX, markerY] = lightPosition.map((position, axis) => 0.5 + (position - 0.5 - cameraPosition[axis]) * scale);
        marker.style.left = `${markerX * 100}%`;
        marker.style.top = `${markerY * 100}%`;
        marker.hidden = markerX < 0 || markerX > 1 || markerY < 0 || markerY > 1;

        const color = parseInt(controls.color.value.slice(1), 16);
        gl.uniform3f(uniform.color, (color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255);
        gl.uniform1f(uniform.height, controls.height.valueAsNumber);
        gl.uniform1f(uniform.intensity, controls.intensity.valueAsNumber);
        gl.uniform1f(uniform.ambient, controls.ambient.valueAsNumber);
        gl.uniform1f(uniform.roughness, controls.roughness.valueAsNumber);
        gl.uniform1f(uniform.metallic, controls.metallic.valueAsNumber);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function requestRender() {
        if (!source || renderRequest) {
            return;
        }
        renderRequest = requestAnimationFrame(() => {
            renderRequest = 0;
            if (source) {
                draw();
            }
        });
    }

    function syncMaterialControls() {
        controls.roughness.disabled = Boolean(material) && maps.smoothness.checked;
        controls.metallic.disabled = Boolean(material) && maps.metallic.checked;
    }

    function setTextures(sourceCanvas, normalCanvas, flipGreen, materialCanvas = null) {
        source = sourceCanvas;
        normals = normalCanvas;
        material = materialCanvas;
        invertGreen = flipGreen;
        const hasTextures = Boolean(source && normals);
        canvas.hidden = !hasTextures;
        empty.hidden = hasTextures;
        syncMaterialControls();
        if (!hasTextures) {
            marker.hidden = true;
            uploadedSource = null;
            uploadedMaterial = null;
            return;
        }
        normalsDirty = true;
        requestRender();
    }

    function movePointer(event) {
        const bounds = canvas.getBoundingClientRect();
        const scale = zoomScale();
        if (drag.mode === 'camera') {
            const [x, y] = drag.camera;
            setCameraPosition([
                x - (event.clientX - drag.x) / (bounds.width * scale),
                y - (event.clientY - drag.y) / (bounds.height * scale),
            ]);
            return;
        }

        const screenPosition = [(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height];
        setLightPosition(screenPosition.map((coordinate, axis) => {
            const bounded = Math.max(0, Math.min(1, coordinate));
            return (bounded - 0.5) / scale + 0.5 + cameraPosition[axis];
        }));
    }

    function announcePositionChange(mode) {
        const eventName = mode === 'camera' ? 'lightingcamerachange' : 'lightingpositionchange';
        canvas.dispatchEvent(new Event(eventName, { bubbles: true }));
    }

    canvas.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || drag) {
            return;
        }
        drag = {
            pointer: event.pointerId,
            mode: interactionMode.value,
            x: event.clientX,
            y: event.clientY,
            camera: cameraPosition,
        };
        canvas.setPointerCapture(drag.pointer);
        canvas.focus({ preventScroll: true });
        movePointer(event);
    });
    canvas.addEventListener('pointermove', (event) => {
        if (drag?.pointer === event.pointerId) {
            movePointer(event);
        }
    });
    function finishDrag(event) {
        if (drag?.pointer === event.pointerId) {
            if (event.type === 'pointerup') {
                movePointer(event);
            }
            const { mode } = drag;
            drag = null;
            announcePositionChange(mode);
        }
    }

    canvas.addEventListener('pointerup', finishDrag);
    canvas.addEventListener('pointercancel', finishDrag);
    canvas.addEventListener('lostpointercapture', finishDrag);

    const keyDirections = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
    };
    canvas.addEventListener('keydown', (event) => {
        const direction = keyDirections[event.key];
        if (!Array.isArray(direction)) {
            return;
        }
        event.preventDefault();
        const mode = interactionMode.value;
        const step = (event.shiftKey ? 0.1 : 0.025) / zoomScale();
        if (mode === 'camera') {
            setCameraPosition(cameraPosition.map((position, axis) => position + step * direction[axis]));
        } else {
            setLightPosition(lightPosition.map((position, axis) => position + step * direction[axis]));
        }
        announcePositionChange(mode);
    });

    Object.values(controls).forEach((control) => control.addEventListener('input', requestRender));
    Object.values(maps).forEach((map) => map.addEventListener('change', () => {
        syncMaterialControls();
        requestRender();
    }));
    zoom.addEventListener('input', requestRender);
    resetView.addEventListener('click', () => {
        zoom.value = zoom.defaultValue;
        setCameraPosition([0, 0]);
        zoom.dispatchEvent(new Event('input', { bubbles: true }));
        announcePositionChange('camera');
    });
    filter.addEventListener('change', requestRender);
    new ResizeObserver(requestRender).observe(preview);
    window.addEventListener('resize', requestRender);
    return { ...previewApi, setTextures };
})();
