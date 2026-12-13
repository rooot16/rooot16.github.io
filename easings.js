const halfTurn = Math.PI;
const elasticPeriod = 2 * Math.PI / 3;
const elasticInOutPeriod = 2 * Math.PI / 4.5;
const back = 1.70158;

function bounceOut(t) {
    const scale = 7.5625;
    const sections = 2.75;
    if (t < 1 / sections) return scale * t * t;
    if (t < 2 / sections) return scale * (t - 1.5 / sections) ** 2 + 0.75;
    if (t < 2.5 / sections) return scale * (t - 2.25 / sections) ** 2 + 0.9375;
    return scale * (t - 2.625 / sections) ** 2 + 0.984375;
}

function mirrorEasing(easeIn) {
    return [easeIn, (t) => 1 - easeIn(1 - t), (t) => (
        t < 0.5 ? easeIn(2 * t) / 2 : 1 - easeIn(2 - 2 * t) / 2
    )];
}

const bounceIn = (t) => 1 - bounceOut(1 - t);
const families = {
    Sine: [
        (t) => 1 - Math.cos(t * halfTurn / 2),
        (t) => Math.sin(t * halfTurn / 2),
        (t) => (1 - Math.cos(t * halfTurn)) / 2,
    ],
    Quad: mirrorEasing((t) => t ** 2),
    Cubic: mirrorEasing((t) => t ** 3),
    Quart: mirrorEasing((t) => t ** 4),
    Quint: mirrorEasing((t) => t ** 5),
    Expo: mirrorEasing((t) => 2 ** (10 * t - 10)),
    Circ: mirrorEasing((t) => 1 - Math.sqrt(1 - t * t)),
    Back: [
        (t) => (back + 1) * t ** 3 - back * t * t,
        (t) => 1 + (back + 1) * (t - 1) ** 3 + back * (t - 1) ** 2,
        (t) => {
            const overshoot = back * 1.525;
            return t < 0.5
                ? (2 * t) ** 2 * ((overshoot + 1) * 2 * t - overshoot) / 2
                : ((2 * t - 2) ** 2 * ((overshoot + 1) * (2 * t - 2) + overshoot) + 2) / 2;
        },
    ],
    Elastic: [
        (t) => -(2 ** (10 * t - 10)) * Math.sin((10 * t - 10.75) * elasticPeriod),
        (t) => 2 ** (-10 * t) * Math.sin((10 * t - 0.75) * elasticPeriod) + 1,
        (t) => t < 0.5
            ? -(2 ** (20 * t - 10)) * Math.sin((20 * t - 11.125) * elasticInOutPeriod) / 2
            : 2 ** (-20 * t + 10) * Math.sin((20 * t - 11.125) * elasticInOutPeriod) / 2 + 1,
    ],
    Bounce: mirrorEasing(bounceIn),
};

const library = document.querySelector('#easing-families');
const detail = document.querySelector('#easing-detail');
const heading = document.querySelector('#easing-name');
const reference = document.querySelector('#easing-reference');
const guides = document.querySelector('#easing-guides');
const graphTitle = document.querySelector('#easing-graph-title');
const curve = document.querySelector('#easing-curve');
const dot = document.querySelector('#easing-dot');
const marker = document.querySelector('#easing-marker');
const track = marker.parentElement;
const replay = document.querySelector('#easing-replay');
const progress = document.querySelector('#easing-progress');
const progressValue = document.querySelector('#easing-progress-value');
const duration = document.querySelector('#easing-duration');
const durationValue = document.querySelector('#easing-duration-value');
const code = document.querySelector('#easing-code');
const copy = document.querySelector('#easing-copy');
const copyStatus = document.querySelector('#easing-copy-status');
const svgNamespace = 'http://www.w3.org/2000/svg';
const mainPlot = { left: 28, top: 32, width: 544, height: 204 };
const thumbnailPlot = { left: 3, top: 4, width: 74, height: 32 };
const sampleCount = 120;
const narrowScreen = window.matchMedia('(max-width: 50rem)');

let active;
let animation;

function drawPath(points, plot, minimum, maximum) {
    return points.map((value, index) => {
        const x = plot.left + index / (points.length - 1) * plot.width;
        const y = plot.top + (maximum - value) / (maximum - minimum) * plot.height;
        return `${index ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
    }).join(' ');
}

function createChoice(name, ease, label = '') {
    const evaluate = (t) => t === 0 || t === 1 ? t : ease(t);
    const points = Array.from({ length: sampleCount + 1 }, (_, index) => evaluate(index / sampleCount));
    const minimum = Math.min(...points);
    const maximum = Math.max(...points);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'easing-choice';
    button.dataset.easing = name;
    button.title = name;
    button.setAttribute('aria-label', name);
    button.setAttribute('aria-pressed', 'false');
    button.textContent = label;

    const svg = document.createElementNS(svgNamespace, 'svg');
    svg.setAttribute('viewBox', '0 0 80 40');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svgNamespace, 'path');
    path.setAttribute('d', drawPath(points, thumbnailPlot, minimum, maximum));
    path.setAttribute('stroke-width', '1.8');
    svg.append(path);
    button.append(svg);

    const choice = { name, evaluate, points, minimum, maximum, button };
    button.addEventListener('click', () => {
        selectCurve(choice);
        if (narrowScreen.matches) {
            detail.scrollIntoView({ block: 'start' });
        }
    });
    return choice;
}

function graphY(value) {
    return mainPlot.top + (active.maximum - value) / (active.maximum - active.minimum) * mainPlot.height;
}

function trackPercent(value) {
    return 7 + 86 * (value - active.minimum) / (active.maximum - active.minimum);
}

function setProgress(t) {
    const value = active.evaluate(t);
    const percent = Math.round(t * 100);
    progress.value = percent;
    progressValue.value = `${percent}%`;
    dot.setAttribute('cx', mainPlot.left + t * mainPlot.width);
    dot.setAttribute('cy', graphY(value));
    marker.style.left = `${trackPercent(value)}%`;
}

function selectCurve(choice) {
    cancelAnimationFrame(animation);
    active?.button.setAttribute('aria-pressed', 'false');
    active = choice;
    active.button.setAttribute('aria-pressed', 'true');
    heading.textContent = active.name;
    siteLanguage.setText(graphTitle, `${active.name} compared with linear easing`, `${active.name} 与线性动画的对比`);
    const x0 = mainPlot.left;
    const x1 = x0 + mainPlot.width;
    const y0 = graphY(0);
    const y1 = graphY(1);
    guides.setAttribute('d', `M${x0} ${y0}H${x1} M${x0} ${y1}H${x1} M${x0} ${mainPlot.top}v${mainPlot.height} M${x1} ${mainPlot.top}v${mainPlot.height}`);
    reference.setAttribute('d', `M${x0} ${y0}L${x1} ${y1}`);
    curve.setAttribute('d', drawPath(active.points, mainPlot, active.minimum, active.maximum));
    track.style.setProperty('--track-start', `${trackPercent(0)}%`);
    track.style.setProperty('--track-end', `${100 - trackPercent(1)}%`);

    const samples = active.points.filter((_, index) => index % 2 === 0).map((value) => Number(value.toFixed(4)));
    const timing = active.name === 'linear' ? 'linear' : `linear(${samples.join(', ')})`;
    code.value = `animation-timing-function: ${timing};`;
    siteLanguage.setText(copyStatus, '', '');
    setProgress(0);
}

const linear = createChoice('linear', (t) => t, 'Linear');
siteLanguage.setText(linear.button.firstChild, 'Linear', '线性');
document.querySelector('#easing-linear-choice').append(linear.button);
const modes = ['In', 'Out', 'InOut'];
const familyNames = {
    Sine: '正弦', Quad: '二次', Cubic: '三次', Quart: '四次', Quint: '五次',
    Expo: '指数', Circ: '圆形', Back: '回退', Elastic: '弹性', Bounce: '弹跳',
};
let initialCurve = linear;

for (const [family, functions] of Object.entries(families)) {
    const row = library.insertRow();
    const familyLabel = document.createElement('th');
    familyLabel.scope = 'row';
    siteLanguage.setText(familyLabel, family, familyNames[family]);
    row.append(familyLabel);
    functions.forEach((ease, index) => {
        const choice = createChoice(`ease${modes[index]}${family}`, ease);
        if (choice.name === 'easeInOutCubic') initialCurve = choice;
        row.insertCell().append(choice.button);
    });
}

replay.addEventListener('click', () => {
    cancelAnimationFrame(animation);
    const start = performance.now();
    const durationMs = duration.valueAsNumber;
    const advance = (now) => {
        const t = Math.max(0, Math.min(1, (now - start) / durationMs));
        setProgress(t);
        if (t < 1) animation = requestAnimationFrame(advance);
    };
    setProgress(0);
    animation = requestAnimationFrame(advance);
});

progress.addEventListener('input', () => {
    cancelAnimationFrame(animation);
    setProgress(progress.valueAsNumber / 100);
});

duration.addEventListener('input', () => {
    durationValue.value = `${(duration.valueAsNumber / 1000).toFixed(1)} s`;
});

copy.addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(code.value);
        siteLanguage.setText(copyStatus, 'Copied CSS.', '已复制 CSS。');
    } catch {
        code.closest('details').open = true;
        code.focus();
        code.select();
        siteLanguage.setText(copyStatus, 'The CSS is selected for copying.', '已选中 CSS，请手动复制。');
    }
});

selectCurve(initialCurve);
