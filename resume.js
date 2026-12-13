function showResume() {
    const chinese = document.documentElement.lang === 'zh-CN';
    const path = `assets/Zeyuan_Song_Gameplay_Resume_${chinese ? 'CN' : 'EN'}`;
    const title = chinese ? 'Zeyuan Song 的中文简历' : 'Zeyuan Song’s English resume';
    const pdf = `${path}.pdf`;
    for (const link of document.querySelectorAll('.resume-actions a')) {
        link.href = pdf;
    }

    // Each resume is a single page. Use its print rendering where inline PDFs are unavailable.
    const image = document.createElement('img');
    image.alt = title;
    image.loading = 'lazy';
    image.src = `${path}.png`;
    const preview = document.querySelector('.resume-preview');
    if (!navigator.pdfViewerEnabled || matchMedia('(pointer: coarse)').matches) {
        preview.replaceChildren(image);
        return;
    }

    const viewer = document.createElement('object');
    viewer.type = 'application/pdf';
    viewer.title = title;
    viewer.data = `${pdf}#toolbar=0&navpanes=0&view=FitH`;
    viewer.append(image);
    preview.replaceChildren(viewer);
}

document.addEventListener('site-language-change', showResume);
showResume();
