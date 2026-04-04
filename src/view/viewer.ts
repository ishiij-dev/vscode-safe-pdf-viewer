interface SafePdfViewerConfig {
  pdfJsUrl: string;
  workerUrl: string;
  pdfUrl: string;
}

import { resolveReaderShortcut } from "./keyboardShortcuts";

interface LinkOpenMessage {
  type: "openExternalLink";
  url: string;
}

interface PdfViewport {
  width: number;
  height: number;
  convertToViewportRectangle(rect: number[]): number[];
}

interface PdfRenderResult {
  promise: Promise<void>;
}

interface PdfAnnotation {
  url?: string;
  unsafeUrl?: string;
  rect?: number[];
}

interface PdfTextItem {
  str?: string;
  width?: number;
  height?: number;
  transform?: number[];
}

interface PdfTextItemWithGeometry extends PdfTextItem {
  str: string;
  transform: number[];
}

interface PdfTextContent {
  items: PdfTextItem[];
}

interface PdfPage {
  getViewport(options: { scale: number }): PdfViewport;
  getAnnotations(options?: { intent?: string }): Promise<PdfAnnotation[]>;
  getTextContent(options?: {
    normalizeWhitespace?: boolean;
    disableCombineTextItems?: boolean;
  }): Promise<PdfTextContent>;
  render(options: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfViewport;
  }): PdfRenderResult;
}

interface PdfDocument {
  numPages: number;
  getPage(num: number): Promise<PdfPage>;
}

interface SearchTextEntry {
  textLower: string;
  rect: number[];
}

interface SearchMatch {
  page: number;
  entryIndex: number;
}

type PageAlign = "top" | "bottom";

const PREFETCH_PAGE_RADIUS = 2;
const THUMB_PREFETCH_RADIUS = 2;
const SEARCH_TEXT_CACHE_MAX_DISTANCE = 24;

declare global {
  interface Window {
    safePdfViewerConfig?: SafePdfViewerConfig;
    acquireVsCodeApi?: () => { postMessage(message: LinkOpenMessage): void };
  }
}

function normalizeExternalUrl(annotation: PdfAnnotation): string | null {
  const url = (annotation.url ?? annotation.unsafeUrl ?? "").trim();
  return url.length > 0 ? url : null;
}

function isPdfTextItem(item: PdfTextItem): item is PdfTextItemWithGeometry {
  return (
    typeof item.str === "string" &&
    Array.isArray(item.transform) &&
    item.transform.length >= 6
  );
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  ) {
    return true;
  }

  return target instanceof HTMLElement && target.isContentEditable;
}

async function main(): Promise<void> {
  const config = window.safePdfViewerConfig;
  if (!config) {
    return;
  }

  const vscodeApi = window.acquireVsCodeApi?.();
  const pdfjsLib = await import(config.pdfJsUrl);
  pdfjsLib.GlobalWorkerOptions.workerSrc = config.workerUrl;

  const canvas = document.getElementById(
    "pdfCanvas",
  ) as HTMLCanvasElement | null;
  const pageStage = document.getElementById(
    "pageStage",
  ) as HTMLDivElement | null;
  const linkLayer = document.getElementById(
    "linkLayer",
  ) as HTMLDivElement | null;
  const searchLayer = document.getElementById(
    "searchLayer",
  ) as HTMLDivElement | null;
  const viewerPane = document.getElementById(
    "viewerPane",
  ) as HTMLDivElement | null;
  const thumbList = document.getElementById(
    "thumbList",
  ) as HTMLDivElement | null;
  const thumbsPane = document.getElementById("thumbsPane");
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
  const searchInput = document.getElementById(
    "searchInput",
  ) as HTMLInputElement | null;
  const searchPrevBtn = document.getElementById(
    "searchPrev",
  ) as HTMLButtonElement | null;
  const searchNextBtn = document.getElementById(
    "searchNext",
  ) as HTMLButtonElement | null;
  const searchCountEl = document.getElementById("searchCount");

  let pdfDoc: PdfDocument | null = null;
  let pageNum = 1;
  let scale = 1.1;
  let rendering = false;
  let pendingPage: number | null = null;
  let thumbObserver: IntersectionObserver | null = null;

  let currentSearchTerm = "";
  let searchMatches: SearchMatch[] = [];
  let activeSearchMatchIndex = -1;
  let searchToken = 0;
  let searching = false;
  let pendingPageAlign: PageAlign | null = null;
  let wheelDeltaAccumulator = 0;
  let lastWheelPageSwitchAt = 0;
  let lastRenderedViewport: PdfViewport | null = null;
  let lastRenderedPageNum = 0;
  let lastRenderedScale = 0;
  let prefetchThumbWindow: ((centerPage: number) => void) | null = null;
  let lastFollowedThumbPage = 0;
  const pageTextCache = new Map<number, SearchTextEntry[]>();

  const setStatus = (message: string): void => {
    if (statusEl) {
      statusEl.textContent = message;
    }
  };

  const updateSearchUi = (): void => {
    const hasMatches = searchMatches.length > 0;

    if (searchPrevBtn) {
      searchPrevBtn.disabled = !hasMatches || rendering || searching;
    }

    if (searchNextBtn) {
      searchNextBtn.disabled = !hasMatches || rendering || searching;
    }

    if (!searchCountEl) {
      return;
    }

    if (!currentSearchTerm.trim()) {
      searchCountEl.textContent = "0 results";
      return;
    }

    if (!hasMatches) {
      searchCountEl.textContent = "0 results";
      return;
    }

    if (activeSearchMatchIndex < 0) {
      searchCountEl.textContent = `${searchMatches.length} results`;
      return;
    }

    searchCountEl.textContent = `${activeSearchMatchIndex + 1} / ${searchMatches.length}`;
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

    if (thumbList) {
      const items =
        thumbList.querySelectorAll<HTMLButtonElement>(".thumb-item");
      let activeItem: HTMLButtonElement | null = null;
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        const itemPage = Number(item.dataset.page ?? "0");
        const isActive = itemPage === pageNum;
        item.classList.toggle("active", isActive);
        if (isActive) {
          activeItem = item;
        }
      }

      if (
        activeItem &&
        thumbsPane instanceof HTMLElement &&
        lastFollowedThumbPage !== pageNum
      ) {
        const paneRect = thumbsPane.getBoundingClientRect();
        const itemRect = activeItem.getBoundingClientRect();
        const fullyVisible =
          itemRect.top >= paneRect.top && itemRect.bottom <= paneRect.bottom;
        if (!fullyVisible) {
          activeItem.scrollIntoView({
            block: "nearest",
            inline: "nearest",
          });
        }
        lastFollowedThumbPage = pageNum;
      }
    }

    prefetchThumbWindow?.(pageNum);
    updateSearchUi();
  };

  const normalizeWheelDelta = (event: WheelEvent): number => {
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
      return event.deltaY * 16;
    }
    if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE && viewerPane) {
      return event.deltaY * viewerPane.clientHeight;
    }
    return event.deltaY;
  };

  const getPageTextEntries = async (
    doc: PdfDocument,
    pageIndex: number,
  ): Promise<SearchTextEntry[]> => {
    const cached = pageTextCache.get(pageIndex);
    if (cached) {
      return cached;
    }

    const page = await doc.getPage(pageIndex);
    const content = await page.getTextContent({
      normalizeWhitespace: true,
      disableCombineTextItems: false,
    });

    const entries: SearchTextEntry[] = [];

    for (const item of content.items) {
      if (!isPdfTextItem(item)) {
        continue;
      }

      const sourceText = item.str.trim();
      if (!sourceText) {
        continue;
      }

      const transform = item.transform;
      const x = Number(transform[4] ?? 0);
      const y = Number(transform[5] ?? 0);
      const width = Math.abs(Number(item.width ?? 0));
      const height = Math.max(
        1,
        Math.abs(Number(item.height ?? 0)) ||
          Math.abs(Number(transform[0] ?? 0)),
      );

      if (!Number.isFinite(x + y + width + height) || width < 1) {
        continue;
      }

      entries.push({
        textLower: sourceText.toLocaleLowerCase(),
        rect: [x, y, x + width, y + height],
      });
    }

    pageTextCache.set(pageIndex, entries);
    return entries;
  };

  const trimSearchTextCache = (centerPage: number): void => {
    for (const cachedPage of pageTextCache.keys()) {
      if (Math.abs(cachedPage - centerPage) > SEARCH_TEXT_CACHE_MAX_DISTANCE) {
        pageTextCache.delete(cachedPage);
      }
    }
  };

  const prefetchNearbyPages = (doc: PdfDocument, centerPage: number): void => {
    const from = Math.max(1, centerPage - PREFETCH_PAGE_RADIUS);
    const to = Math.min(doc.numPages, centerPage + PREFETCH_PAGE_RADIUS);
    for (let pageIndex = from; pageIndex <= to; pageIndex += 1) {
      if (pageIndex === centerPage) {
        continue;
      }
      void doc.getPage(pageIndex).catch(() => {});
    }
  };

  const buildSearchMatches = async (
    termLower: string,
    token: number,
  ): Promise<SearchMatch[] | null> => {
    if (!pdfDoc) {
      return [];
    }

    const doc = pdfDoc;
    const matches: SearchMatch[] = [];

    for (let pageIndex = 1; pageIndex <= doc.numPages; pageIndex += 1) {
      if (token !== searchToken) {
        return null;
      }

      const entries = await getPageTextEntries(doc, pageIndex);
      entries.forEach((entry, entryIndex) => {
        if (entry.textLower.includes(termLower)) {
          matches.push({ page: pageIndex, entryIndex });
        }
      });
    }

    return matches;
  };

  const buildThumbnails = async (): Promise<void> => {
    if (!pdfDoc || !thumbList) {
      return;
    }
    const doc = pdfDoc;

    thumbObserver?.disconnect();
    thumbObserver = null;
    prefetchThumbWindow = null;
    thumbList.replaceChildren();
    const maxThumbWidth = 140;
    const renderScaleCap =
      doc.numPages > 80 ? 0.18 : doc.numPages > 40 ? 0.22 : 0.25;
    const renderingPages = new Set<number>();

    const renderThumbnailForItem = async (
      item: HTMLButtonElement,
      pageIndex: number,
    ): Promise<void> => {
      if (item.dataset.rendered === "true" || renderingPages.has(pageIndex)) {
        return;
      }

      renderingPages.add(pageIndex);

      const previewCanvas = item.querySelector("canvas");
      const label = item.querySelector(".thumb-label");
      if (!(previewCanvas instanceof HTMLCanvasElement) || !label) {
        renderingPages.delete(pageIndex);
        return;
      }

      try {
        const thumbPage = await doc.getPage(pageIndex);
        const baseViewport = thumbPage.getViewport({ scale: 1 });
        const thumbScale = maxThumbWidth / Math.max(1, baseViewport.width);
        const thumbViewport = thumbPage.getViewport({
          scale: Math.min(renderScaleCap, thumbScale),
        });
        previewCanvas.width = Math.floor(thumbViewport.width);
        previewCanvas.height = Math.floor(thumbViewport.height);

        const thumbContext = previewCanvas.getContext("2d", { alpha: false });
        if (thumbContext) {
          await thumbPage.render({
            canvasContext: thumbContext,
            viewport: thumbViewport,
          }).promise;
        } else {
          label.textContent = `Page ${pageIndex} (preview unavailable)`;
        }
      } catch {
        label.textContent = `Page ${pageIndex} (preview failed)`;
      } finally {
        item.dataset.rendered = "true";
        renderingPages.delete(pageIndex);
      }
    };

    const renderThumbnailWindow = (centerPage: number): void => {
      const from = Math.max(1, centerPage - THUMB_PREFETCH_RADIUS);
      const to = Math.min(doc.numPages, centerPage + THUMB_PREFETCH_RADIUS);
      for (let pageIndex = from; pageIndex <= to; pageIndex += 1) {
        const item = thumbList.querySelector<HTMLButtonElement>(
          `.thumb-item[data-page="${pageIndex}"]`,
        );
        if (!item) {
          continue;
        }
        void renderThumbnailForItem(item, pageIndex);
      }
    };
    prefetchThumbWindow = renderThumbnailWindow;

    if (typeof IntersectionObserver !== "undefined") {
      thumbObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) {
              continue;
            }

            const item = entry.target;
            if (!(item instanceof HTMLButtonElement)) {
              continue;
            }

            const itemPage = Number(item.dataset.page ?? "0");
            if (itemPage > 0) {
              void renderThumbnailForItem(item, itemPage);
            }
          }
        },
        {
          root: thumbsPane,
          rootMargin: "240px 0px",
        },
      );
    }

    const eagerInitialThumbnails =
      doc.numPages > 200 ? 2 : doc.numPages > 80 ? 4 : 8;

    for (let pageIndex = 1; pageIndex <= doc.numPages; pageIndex += 1) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "thumb-item";
      item.dataset.page = String(pageIndex);
      item.dataset.rendered = "false";
      item.addEventListener("click", async () => {
        await queueRenderPage(pageIndex);
      });

      const previewCanvas = document.createElement("canvas");
      const label = document.createElement("div");
      label.className = "thumb-label";
      label.textContent = `Page ${pageIndex}`;
      item.append(previewCanvas, label);
      thumbList.append(item);

      if (thumbObserver) {
        thumbObserver.observe(item);
      } else {
        await renderThumbnailForItem(item, pageIndex);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      if (pageIndex <= eagerInitialThumbnails) {
        void renderThumbnailForItem(item, pageIndex);
      }
    }

    renderThumbnailWindow(pageNum);
    updateControls();
  };

  const renderLinkLayer = async (
    page: PdfPage,
    viewport: PdfViewport,
  ): Promise<void> => {
    if (!linkLayer) {
      return;
    }

    linkLayer.replaceChildren();

    const annotations = await page.getAnnotations({ intent: "display" });
    for (const annotation of annotations) {
      const url = normalizeExternalUrl(annotation);
      if (!url || !annotation.rect || annotation.rect.length !== 4) {
        continue;
      }

      const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(
        annotation.rect,
      );

      const anchor = document.createElement("a");
      anchor.className = "link-hit";
      anchor.href = url;
      anchor.title = url;
      anchor.style.left = `${Math.min(x1, x2)}px`;
      anchor.style.top = `${Math.min(y1, y2)}px`;
      anchor.style.width = `${Math.abs(x2 - x1)}px`;
      anchor.style.height = `${Math.abs(y2 - y1)}px`;
      anchor.addEventListener("click", (event) => {
        event.preventDefault();
        if (vscodeApi) {
          vscodeApi.postMessage({ type: "openExternalLink", url });
          return;
        }

        void window.open(url, "_blank", "noopener,noreferrer");
      });

      linkLayer.append(anchor);
    }
  };

  const renderSearchLayer = async (
    doc: PdfDocument,
    viewport: PdfViewport,
    currentPage: number,
  ): Promise<void> => {
    if (!searchLayer) {
      return;
    }

    searchLayer.replaceChildren();

    if (!currentSearchTerm || searchMatches.length === 0) {
      return;
    }

    const entries = await getPageTextEntries(doc, currentPage);
    searchMatches.forEach((match, index) => {
      if (match.page !== currentPage) {
        return;
      }

      const entry = entries[match.entryIndex];
      if (!entry) {
        return;
      }

      const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(entry.rect);
      const hit = document.createElement("div");
      hit.className = "search-hit";
      if (index === activeSearchMatchIndex) {
        hit.classList.add("active");
      }
      hit.style.left = `${Math.min(x1, x2)}px`;
      hit.style.top = `${Math.min(y1, y2)}px`;
      hit.style.width = `${Math.abs(x2 - x1)}px`;
      hit.style.height = `${Math.abs(y2 - y1)}px`;
      searchLayer.append(hit);
    });
  };

  const refreshSearchLayerForCurrentPage = async (): Promise<void> => {
    if (!pdfDoc || !lastRenderedViewport || pageNum !== lastRenderedPageNum) {
      return;
    }

    await renderSearchLayer(pdfDoc, lastRenderedViewport, pageNum);
  };

  const renderPage = async (
    num: number,
    align: PageAlign | null,
  ): Promise<void> => {
    if (
      !pdfDoc ||
      !context ||
      !canvas ||
      !pageStage ||
      !linkLayer ||
      !searchLayer
    ) {
      return;
    }

    rendering = true;
    updateControls();
    setStatus(`Rendering page ${num}...`);

    let queuedPage: number | null = null;
    let queuedAlign: PageAlign | null = null;
    try {
      const doc = pdfDoc;
      const page = await doc.getPage(num);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      pageStage.style.width = `${canvas.width}px`;
      pageStage.style.height = `${canvas.height}px`;
      linkLayer.style.width = `${canvas.width}px`;
      linkLayer.style.height = `${canvas.height}px`;
      searchLayer.style.width = `${canvas.width}px`;
      searchLayer.style.height = `${canvas.height}px`;

      await page.render({
        canvasContext: context,
        viewport,
      }).promise;

      await renderSearchLayer(doc, viewport, num);
      await renderLinkLayer(page, viewport);
      trimSearchTextCache(num);
      prefetchNearbyPages(doc, num);

      lastRenderedViewport = viewport;
      lastRenderedPageNum = num;
      lastRenderedScale = scale;

      if (viewerPane) {
        if (align === "top") {
          viewerPane.scrollTop = 0;
        } else if (align === "bottom") {
          viewerPane.scrollTop = Math.max(
            0,
            viewerPane.scrollHeight - viewerPane.clientHeight,
          );
        }
      }
      setStatus("Ready");
    } catch (error) {
      console.error(error);
      setStatus(`Failed to render page ${num}`);
    } finally {
      rendering = false;
      updateControls();
      if (pendingPage !== null) {
        queuedPage = pendingPage;
        queuedAlign = pendingPageAlign;
        pendingPage = null;
        pendingPageAlign = null;
      }
    }

    if (queuedPage !== null) {
      await queueRenderPage(queuedPage, queuedAlign);
    }
  };

  const queueRenderPage = async (
    num: number,
    align: PageAlign | null = null,
  ): Promise<void> => {
    if (
      !rendering &&
      align === null &&
      num === pageNum &&
      num === lastRenderedPageNum &&
      scale === lastRenderedScale &&
      lastRenderedViewport
    ) {
      return;
    }

    pendingPageAlign = align;
    if (rendering) {
      pendingPage = num;
      return;
    }

    pageNum = num;
    updateControls();
    await renderPage(num, align);
  };

  const movePageByWheel = async (delta: number): Promise<void> => {
    if (!pdfDoc || delta === 0) {
      return;
    }

    const nextPage = pageNum + delta;
    if (nextPage < 1 || nextPage > pdfDoc.numPages) {
      return;
    }

    await queueRenderPage(nextPage, delta > 0 ? "top" : "bottom");
  };

  const movePageByDelta = async (delta: number): Promise<void> => {
    if (!pdfDoc || delta === 0) {
      return;
    }

    const nextPage = pageNum + delta;
    if (nextPage < 1 || nextPage > pdfDoc.numPages) {
      return;
    }

    await queueRenderPage(nextPage);
  };

  const zoomByDelta = async (delta: number): Promise<void> => {
    const nextScale = Math.max(0.5, Math.min(3.0, scale + delta));
    if (nextScale === scale) {
      return;
    }
    scale = nextScale;
    await queueRenderPage(pageNum);
  };

  const moveSearchMatch = async (delta: number): Promise<void> => {
    if (searching || searchMatches.length === 0) {
      return;
    }

    const total = searchMatches.length;
    const base = activeSearchMatchIndex < 0 ? 0 : activeSearchMatchIndex;
    const next = (base + delta + total) % total;
    activeSearchMatchIndex = next;

    const target = searchMatches[next];
    if (target.page === pageNum) {
      await refreshSearchLayerForCurrentPage();
    } else {
      await queueRenderPage(target.page);
    }
    updateSearchUi();
  };

  const applySearch = async (rawTerm: string): Promise<void> => {
    const normalized = rawTerm.trim();
    currentSearchTerm = normalized;
    const token = ++searchToken;
    searching = normalized.length > 0;

    if (!normalized) {
      searchMatches = [];
      activeSearchMatchIndex = -1;
      searching = false;
      updateSearchUi();
      await refreshSearchLayerForCurrentPage();
      return;
    }

    updateSearchUi();
    const termLower = normalized.toLocaleLowerCase();
    setStatus(`Searching "${normalized}"...`);
    try {
      const matches = await buildSearchMatches(termLower, token);
      if (matches === null || token !== searchToken) {
        return;
      }

      searchMatches = matches;
      if (matches.length === 0) {
        activeSearchMatchIndex = -1;
        updateSearchUi();
        setStatus("No matches found");
        await refreshSearchLayerForCurrentPage();
        return;
      }

      const samePageIndex = matches.findIndex(
        (match) => match.page === pageNum,
      );
      activeSearchMatchIndex = samePageIndex >= 0 ? samePageIndex : 0;
      const active = matches[activeSearchMatchIndex];
      updateSearchUi();

      if (active.page === pageNum) {
        await refreshSearchLayerForCurrentPage();
      } else {
        await queueRenderPage(active.page);
      }
      setStatus("Ready");
    } catch (error) {
      if (token !== searchToken) {
        return;
      }
      console.error(error);
      searchMatches = [];
      activeSearchMatchIndex = -1;
      setStatus("Search failed");
      await refreshSearchLayerForCurrentPage();
    } finally {
      if (token === searchToken) {
        searching = false;
        updateSearchUi();
      }
    }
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

  searchPrevBtn?.addEventListener("click", async () => {
    await moveSearchMatch(-1);
  });

  searchNextBtn?.addEventListener("click", async () => {
    await moveSearchMatch(1);
  });

  searchInput?.addEventListener("input", () => {
    void applySearch(searchInput.value);
  });

  searchInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void moveSearchMatch(event.shiftKey ? -1 : 1);
    }
  });

  window.addEventListener("keydown", (event) => {
    const action = resolveReaderShortcut({
      key: event.key,
      code: event.code,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      altKey: event.altKey,
      targetIsEditable: isEditableTarget(event.target),
    });

    if (action.type === "none") {
      return;
    }

    if (action.type === "focusSearch") {
      if (!searchInput) {
        return;
      }
      event.preventDefault();
      searchInput.focus();
      searchInput.select();
      return;
    }

    event.preventDefault();

    if (action.type === "pageDelta") {
      void movePageByDelta(action.delta);
      return;
    }

    if (action.type === "jumpPage") {
      if (action.target === "first") {
        void queueRenderPage(1);
      } else if (pdfDoc) {
        void queueRenderPage(pdfDoc.numPages);
      }
      return;
    }

    if (action.type === "zoomDelta") {
      void zoomByDelta(action.delta);
    }
  });

  if (viewerPane) {
    viewerPane.addEventListener(
      "wheel",
      (event) => {
        if (!pdfDoc || event.ctrlKey) {
          return;
        }

        const atTop = viewerPane.scrollTop <= 1;
        const atBottom =
          viewerPane.scrollTop + viewerPane.clientHeight >=
          viewerPane.scrollHeight - 1;

        const deltaY = normalizeWheelDelta(event);
        if ((deltaY < 0 && !atTop) || (deltaY > 0 && !atBottom)) {
          return;
        }

        event.preventDefault();
        wheelDeltaAccumulator += deltaY;

        const now = Date.now();
        const switchThreshold = 120;
        const cooldownMs = 90;
        if (
          Math.abs(wheelDeltaAccumulator) < switchThreshold ||
          now - lastWheelPageSwitchAt < cooldownMs
        ) {
          return;
        }

        const direction = wheelDeltaAccumulator > 0 ? 1 : -1;
        wheelDeltaAccumulator = 0;
        lastWheelPageSwitchAt = now;
        void movePageByWheel(direction);
      },
      { passive: false },
    );
  }

  try {
    const loadingTask = pdfjsLib.getDocument({
      url: config.pdfUrl,
      isEvalSupported: false,
      enableXfa: false,
      stopAtErrors: true,
    });

    pdfDoc = await loadingTask.promise;
    pageTextCache.clear();
    lastRenderedViewport = null;
    lastRenderedPageNum = 0;
    lastRenderedScale = 0;
    pageNum = 1;
    updateControls();
    void buildThumbnails();
    await renderPage(pageNum, null);
  } catch (error) {
    console.error(error);
    setStatus("Failed to load PDF. Open externally if needed.");
  }
}

void main();
