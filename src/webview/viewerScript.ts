export interface ViewerScriptParams {
  pdfJsUri: string;
  workerJsUri: string;
  pdfFileUri: string;
}

export function buildViewerScript(params: ViewerScriptParams): string {
  return `
    import * as pdfjsLib from '${params.pdfJsUri}';

    const pdfUrl = '${params.pdfFileUri}';
    const workerUrl = '${params.workerJsUri}';

    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

    const canvas = document.getElementById('pdfCanvas');
    const context = canvas.getContext('2d', { alpha: false });
    const pageEl = document.getElementById('page');
    const statusEl = document.getElementById('status');
    const prevBtn = document.getElementById('prev');
    const nextBtn = document.getElementById('next');
    const zoomInBtn = document.getElementById('zoomIn');
    const zoomOutBtn = document.getElementById('zoomOut');

    let pdfDoc = null;
    let pageNum = 1;
    let scale = 1.1;
    let rendering = false;
    let pendingPage = null;

    const setStatus = (message) => {
      statusEl.textContent = message;
    };

    const updateControls = () => {
      const total = pdfDoc ? pdfDoc.numPages : 1;
      pageEl.textContent = 'Page ' + pageNum + ' / ' + total;
      prevBtn.disabled = pageNum <= 1 || rendering;
      nextBtn.disabled = pageNum >= total || rendering;
      zoomInBtn.disabled = rendering;
      zoomOutBtn.disabled = rendering;
    };

    const renderPage = async (num) => {
      if (!pdfDoc || !context) {
        return;
      }

      rendering = true;
      updateControls();
      setStatus('Rendering page ' + num + '...');

      const page = await pdfDoc.getPage(num);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);

      await page.render({
        canvasContext: context,
        viewport
      }).promise;

      rendering = false;
      updateControls();
      setStatus('Ready');

      if (pendingPage !== null) {
        const next = pendingPage;
        pendingPage = null;
        await queueRenderPage(next);
      }
    };

    const queueRenderPage = async (num) => {
      if (rendering) {
        pendingPage = num;
        return;
      }
      pageNum = num;
      updateControls();
      await renderPage(num);
    };

    prevBtn.addEventListener('click', async () => {
      if (pageNum <= 1) return;
      await queueRenderPage(pageNum - 1);
    });

    nextBtn.addEventListener('click', async () => {
      if (!pdfDoc || pageNum >= pdfDoc.numPages) return;
      await queueRenderPage(pageNum + 1);
    });

    zoomInBtn.addEventListener('click', async () => {
      scale = Math.min(3.0, scale + 0.15);
      await queueRenderPage(pageNum);
    });

    zoomOutBtn.addEventListener('click', async () => {
      scale = Math.max(0.5, scale - 0.15);
      await queueRenderPage(pageNum);
    });

    try {
      const loadingTask = pdfjsLib.getDocument({
        url: pdfUrl,
        isEvalSupported: false,
        enableXfa: false,
        stopAtErrors: true
      });

      pdfDoc = await loadingTask.promise;
      pageNum = 1;
      updateControls();
      await renderPage(pageNum);
    } catch (error) {
      console.error(error);
      setStatus('Failed to load PDF. Open externally if needed.');
    }
  `;
}
