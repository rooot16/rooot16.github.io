const trainer = document.querySelector('#combo-trainer');
const sequence = trainer.querySelector('.combo-sequence');
const status = trainer.querySelector('.trainer-status');
const directions = {
    ArrowLeft: '←',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowRight: '→',
};
const directionKeys = Object.keys(directions);
let combo = [];
let steps = [];
let matched = 0;

function updateCombo(message) {
    steps.forEach((step, index) => {
        step.classList.toggle('is-matched', index < matched);
        if (index === matched) {
            step.setAttribute('aria-current', 'step');
        } else {
            step.removeAttribute('aria-current');
        }
    });
    status.textContent = message;
}

function startCombo() {
    combo = Array.from({ length: 3 }, () => directionKeys[Math.floor(Math.random() * directionKeys.length)]);
    steps = combo.map((key) => {
        const step = document.createElement('li');
        step.className = 'combo-step';
        step.textContent = directions[key];
        step.setAttribute('aria-label', key.slice('Arrow'.length));
        return step;
    });
    sequence.replaceChildren(...steps);
    matched = 0;
    updateCombo('Match the pattern.');
}

function enterDirection(key) {
    if (matched === combo.length) {
        return;
    }

    if (key !== combo[matched]) {
        matched = 0;
        updateCombo('Miss! Try from the first arrow.');
        return;
    }

    matched += 1;
    updateCombo(matched === combo.length ? 'Combo landed! Reset for another.' : `${matched} of ${combo.length} matched.`);
}

trainer.querySelectorAll('[data-key]').forEach((button) => {
    button.addEventListener('click', () => enterDirection(button.dataset.key));
});

trainer.querySelector('.reset-combo').addEventListener('click', startCombo);
trainer.addEventListener('keydown', (event) => {
    if (!directionKeys.includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) {
        return;
    }

    event.preventDefault();
    if (!event.repeat) {
        enterDirection(event.key);
    }
});

startCombo();
trainer.hidden = false;
