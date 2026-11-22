const gamePlayer = document.querySelector('#game-player');
const gameScreen = gamePlayer.querySelector('.game-player-screen');
const gameViewport = gameScreen.querySelector('.game-player-viewport');
const gameFrame = gamePlayer.querySelector('iframe');
const gameTitle = gamePlayer.querySelector('#game-player-title');
const gameSource = gamePlayer.querySelector('.game-player-source');
const fullscreenButton = gamePlayer.querySelector('.game-player-fullscreen');
const playerPoster = gamePlayer.querySelector('.game-player-poster');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let itchAspectRatio;

// Both uploaded Unity templates omit their footer on these mobile user agents.
if (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) {
    gameViewport.classList.add('unity-mobile');
}

function fitGameCanvas() {
    if (!gamePlayer.open) {
        return;
    }

    const viewportWidth = Math.min(gameScreen.clientWidth, gameScreen.clientHeight * itchAspectRatio);
    const viewportHeight = viewportWidth / itchAspectRatio;
    const scaleX = viewportWidth / gameViewport.offsetWidth;
    const scaleY = viewportHeight / gameViewport.offsetHeight;
    // Render enough pixels on both axes before fitting the fixed Unity canvas to the itch viewport.
    const zoom = Math.max(scaleX, scaleY);
    gameViewport.style.setProperty('--canvas-scale', zoom);
    gameViewport.style.setProperty('--canvas-fit-x', scaleX / zoom);
    gameViewport.style.setProperty('--canvas-fit-y', scaleY / zoom);
}

new ResizeObserver(fitGameCanvas).observe(gameScreen);

function animateGameOpening(playLink, coverBounds) {
    const playerBounds = gamePlayer.getBoundingClientRect();
    const originWidth = coverBounds.width * 0.64;
    const originHeight = coverBounds.height * 0.64;
    const originX = coverBounds.left + (coverBounds.width - originWidth) / 2;
    const originY = coverBounds.top + (coverBounds.height - originHeight) / 2;
    const startTransform = `translate(${originX - playerBounds.left}px, ${originY - playerBounds.top}px) scale(${originWidth / playerBounds.width}, ${originHeight / playerBounds.height})`;
    const coverImage = playLink.querySelector('img');
    const duration = 340;

    playerPoster.src = coverImage.currentSrc;
    playerPoster.style.background = getComputedStyle(playLink).background;
    playerPoster.style.objectFit = getComputedStyle(coverImage).objectFit;

    gamePlayer.animate([
        { transform: startTransform, borderRadius: '2.5rem', opacity: 0.8 },
        { transform: 'none', borderRadius: '0.7rem', opacity: 1 },
    ], { duration, easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)' });

    playerPoster.animate([
        { opacity: 1 },
        { opacity: 0.72, offset: 0.44 },
        { opacity: 0 },
    ], { duration });
}

for (const playLink of document.querySelectorAll('[data-game-embed]')) {
    playLink.addEventListener('click', (event) => {
        if (typeof gamePlayer.showModal !== 'function' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
            return;
        }

        event.preventDefault();
        const coverBounds = playLink.getBoundingClientRect();
        const title = playLink.closest('.game-card').querySelector('h3').textContent;
        const itchWidth = Number(playLink.dataset.itchWidth);
        const itchHeight = Number(playLink.dataset.itchHeight);
        itchAspectRatio = itchWidth / itchHeight;
        gamePlayer.style.setProperty('--itch-width', `${itchWidth}px`);
        gamePlayer.style.setProperty('--itch-aspect-ratio', itchAspectRatio);
        gameTitle.textContent = title;
        gameFrame.title = title;
        gameSource.href = playLink.href;
        gameFrame.src = playLink.dataset.gameEmbed;
        gamePlayer.showModal();
        fitGameCanvas();
        if (!reducedMotion.matches) {
            animateGameOpening(playLink, coverBounds);
        }
    });
}

function setPlayerExpanded(expanded) {
    gamePlayer.classList.toggle('is-expanded', expanded);
    fullscreenButton.textContent = expanded ? 'Restore' : 'Fullscreen';
}

fullscreenButton.addEventListener('click', async () => {
    if (gamePlayer.classList.contains('is-expanded')) {
        setPlayerExpanded(false);
        return;
    }

    try {
        await gameScreen.requestFullscreen();
    } catch {
        setPlayerExpanded(true);
    }
});

gamePlayer.addEventListener('cancel', (event) => {
    if (document.fullscreenElement === gameScreen) {
        event.preventDefault();
        document.exitFullscreen();
    }
});

gamePlayer.addEventListener('close', () => {
    for (const animation of gamePlayer.getAnimations({ subtree: true })) {
        animation.cancel();
    }
    setPlayerExpanded(false);
    gameFrame.removeAttribute('src');
});
