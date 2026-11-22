const gamePlayer = document.querySelector('#game-player');
const gameFrame = gamePlayer.querySelector('iframe');
const gameTitle = gamePlayer.querySelector('#game-player-title');
const gameSource = gamePlayer.querySelector('.game-player-source');

for (const playLink of document.querySelectorAll('[data-game-embed]')) {
    playLink.addEventListener('click', (event) => {
        if (typeof gamePlayer.showModal !== 'function' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
            return;
        }

        event.preventDefault();
        const title = playLink.closest('.game-card').querySelector('h3').textContent;
        gameTitle.textContent = title;
        gameFrame.title = title;
        gameSource.href = playLink.href;
        gamePlayer.style.setProperty('--game-ratio', playLink.dataset.gameAspect);
        gameFrame.src = playLink.dataset.gameEmbed;
        gamePlayer.showModal();
    });
}

gamePlayer.addEventListener('close', () => {
    gameFrame.removeAttribute('src');
});
