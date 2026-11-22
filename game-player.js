const gamePlayer = document.querySelector('#game-player');
const gameFrame = gamePlayer.querySelector('iframe');
const gameTitle = gamePlayer.querySelector('#game-player-title');
const playerPoster = gamePlayer.querySelector('.game-player-poster');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// The two shipped Unity templates already hide this footer on mobile.
gameFrame.classList.toggle('unity-desktop', !/iPhone|iPad|iPod|Android/i.test(navigator.userAgent));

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
        { transform: 'none', borderRadius: '0.9rem', opacity: 1 },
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
        const { embedWidth, embedHeight } = playLink.dataset;
        gamePlayer.style.setProperty('--embed-width', embedWidth ?? '');
        gamePlayer.style.setProperty('--embed-height', embedHeight ?? '');
        gameTitle.textContent = title;
        gameFrame.title = title;
        gameFrame.src = playLink.dataset.gameEmbed;
        gamePlayer.showModal();
        if (!reducedMotion.matches) {
            animateGameOpening(playLink, coverBounds);
        }
    });
}

gamePlayer.addEventListener('cancel', (event) => {
    if (document.fullscreenElement === gameFrame) {
        event.preventDefault();
        document.exitFullscreen();
    }
});

gamePlayer.addEventListener('close', () => {
    for (const animation of gamePlayer.getAnimations({ subtree: true })) {
        animation.cancel();
    }
    gameFrame.removeAttribute('src');
});
