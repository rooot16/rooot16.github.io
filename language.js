const siteLanguage = (() => {
    const key = 'rooot16.language';
    const toggle = document.querySelector('.language-toggle');
    const translations = new Map();

    function preferredLanguage() {
        try {
            const saved = localStorage.getItem(key);
            if (saved === 'en' || saved === 'zh-CN') return saved;
        } catch {
            // Storage is optional, including in private browsing.
        }
        const primary = navigator.languages?.[0] || navigator.language || 'en';
        return /^zh(?:-|$)/i.test(primary) ? 'zh-CN' : 'en';
    }

    let language = preferredLanguage();

    function setText(node, english, chinese) {
        const pair = { en: english, 'zh-CN': chinese };
        translations.set(node, pair);
        node.textContent = pair[language];
    }

    // Translate only the label text, leaving nested icons, inputs and canvases intact.
    for (const element of document.querySelectorAll('[data-zh]')) {
        const text = [...element.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.data.trim());
        if (text) setText(text, text.data, text.data.replace(text.data.trim(), element.dataset.zh));
    }
    for (const attribute of ['aria-label', 'title', 'alt', 'content']) {
        for (const element of document.querySelectorAll(`[data-zh-${attribute}]`)) {
            const node = element.getAttributeNode(attribute);
            setText(node, node.value, element.getAttribute(`data-zh-${attribute}`));
        }
    }

    function renderLanguage() {
        document.documentElement.lang = language;
        const chinese = language === 'zh-CN';
        toggle.lang = chinese ? 'en' : 'zh-CN';
        toggle.title = chinese ? 'Switch to English' : '切换到简体中文';
        toggle.setAttribute('aria-label', toggle.title);
        toggle.hidden = false;
    }

    function switchLanguage(next) {
        if (next === language) return;
        language = next;
        renderLanguage();
        for (const [node, pair] of translations) node.textContent = pair[language];
        document.dispatchEvent(new Event('site-language-change'));
    }

    renderLanguage();
    toggle.addEventListener('click', () => {
        switchLanguage(language === 'en' ? 'zh-CN' : 'en');
        try {
            localStorage.setItem(key, language);
        } catch {
            // The current page can still switch without saving a preference.
        }
    });
    window.addEventListener('pageshow', event => {
        if (event.persisted) switchLanguage(preferredLanguage());
    });

    return { setText, englishText: node => translations.get(node)?.en ?? node.textContent };
})();
