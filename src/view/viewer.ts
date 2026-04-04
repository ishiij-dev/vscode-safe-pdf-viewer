interface SafePdfViewerConfig {
  pdfJsUrl: string;
  workerUrl: string;
  pdfUrl: string;
}

export {};

interface PdfViewport {
  width: number;
  height: number;
}

interface PdfRenderResult {
  promise: Promise<void>;
}

interface PdfPage {
  getViewport(options: { scale: number }): PdfViewport;
  render(options: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfViewport;
  }): PdfRenderResult;
}

interface PdfDocument {
  numPages: number;
  getPage(num: number): Promise<PdfPage>;
}

declare global {
  interface Window {
    safePdfViewerConfig?: SafePdfViewerConfig;
  }
}

async function main(): Promise<void> {
  const config = window.safePdfViewerConfig;
  if (!config) {
    return;
  }

  const pdfjsLib = await import(config.pdfJsUrl);
  pdfjsLib.GlobalWorkerOptions.workerSrc = config.workerUrl;

  const canvas = document.getElementById(
    "pdfCanvas",
  ) as HTMLCanvasElement | null;
  const context = canvas?.getContext("2d", { alpha: false }) ?? null;
  const pageEl = document.getElementById("page");
  const statusEl = document.getElementById("status");
  const prevBtn = document.getElementById("prev") as HTMLButtonElement | null;
  const nextBtn = document.getElementById("next") as HTMLButtonElement | null;
  const zoomInBtn = document.getElementById(
    "zoomIn",
  ) as HTMLButtonElement | null;
  const zoomOutBtn = document.getElementById(
    "zoomOut",
  ) as HTMLButtonElement | null;

  let pdfDoc: PdfDocument | null = null;
  let pageNum = 1;
  let scale = 1.1;
  let rendering = false;
  let pendingPage: number | null = null;

  const setStatus = (message: string): void => {
    if (statusEl) {
      statusEl.textContent = message;
    }
  };

  const updateControls = (): void => {
    const total = pdfDoc ? pdfDoc.numPages : 1;
    if (pageEl) {
      pageEl.textContent = `Page ${pageNum} / ${total}`;
    }

    if (prevBtn) prevBtn.disabled = pageNum <= 1 || rendering;
    if (nextBtn) nextBtn.disabled = pageNum >= total || rendering;
    if (zoomInBtn) zoomInBtn.disabled = rendering;
    if (zoomOutBtn) zoomOutBtn.disabled = rendering;
  };

  const renderPage = async (num: number): Promise<void> => {
    if (!pdfDoc || !context || !canvas) {
      return;
    }

    rendering = true;
    updateControls();
    setStatus(`Rendering page ${num}...`);

    const page = await pdfDoc.getPage(num);
    const viewport = page.getViewport({ scale });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);

    await page.render({
      canvasContext: context,
      viewport,
    }).promise;

    rendering = false;
    updateControls();
    setStatus("Ready");

    if (pendingPage !== null) {
      const next = pendingPage;
      pendingPage = null;
      await queueRenderPage(next);
    }
  };

  const queueRenderPage = async (num: number): Promise<void> => {
    if (rendering) {
      pendingPage = num;
      return;
    }

    pageNum = num;
    updateControls();
    await renderPage(num);
  };

  prevBtn?.addEventListener("click", async () => {
    if (pageNum <= 1) return;
    await queueRenderPage(pageNum - 1);
  });

  nextBtn?.addEventListener("click", async () => {
    if (!pdfDoc || pageNum >= pdfDoc.numPages) return;
    await queueRenderPage(pageNum + 1);
  });

  zoomInBtn?.addEventListener("click", async () => {
    scale = Math.min(3.0, scale + 0.15);
    await queueRenderPage(pageNum);
  });

  zoomOutBtn?.addEventListener("click", async () => {
    scale = Math.max(0.5, scale - 0.15);
    await queueRenderPage(pageNum);
  });

  try {
    const loadingTask = pdfjsLib.getDocument({
      url: config.pdfUrl,
      isEvalSupported: false,
      enableXfa: false,
      stopAtErrors: true,
    });

    pdfDoc = await loadingTask.promise;
    pageNum = 1;
    updateControls();
    await renderPage(pageNum);
  } catch (error) {
    console.error(error);
    setStatus("Failed to load PDF. Open externally if needed.");
  }
}

void main();
