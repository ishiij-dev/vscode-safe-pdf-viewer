"use strict";
(() => {
  // src/view/viewer.ts
  function normalizeExternalUrl(annotation) {
    const url = (annotation.url ?? annotation.unsafeUrl ?? "").trim();
    return url.length > 0 ? url : null;
  }
  async function main() {
    const config = window.safePdfViewerConfig;
    if (!config) {
      return;
    }
    const vscodeApi = window.acquireVsCodeApi?.();
    const pdfjsLib = await import(config.pdfJsUrl);
    pdfjsLib.GlobalWorkerOptions.workerSrc = config.workerUrl;
    const canvas = document.getElementById(
      "pdfCanvas"
    );
    const pageStage = document.getElementById(
      "pageStage"
    );
    const linkLayer = document.getElementById(
      "linkLayer"
    );
    const thumbList = document.getElementById(
      "thumbList"
    );
    const thumbsPane = document.getElementById("thumbsPane");
    const context = canvas?.getContext("2d", { alpha: false }) ?? null;
    const pageEl = document.getElementById("page");
    const statusEl = document.getElementById("status");
    const prevBtn = document.getElementById("prev");
    const nextBtn = document.getElementById("next");
    const zoomInBtn = document.getElementById(
      "zoomIn"
    );
    const zoomOutBtn = document.getElementById(
      "zoomOut"
    );
    let pdfDoc = null;
    let pageNum = 1;
    let scale = 1.1;
    let rendering = false;
    let pendingPage = null;
    let thumbObserver = null;
    const setStatus = (message) => {
      if (statusEl) {
        statusEl.textContent = message;
      }
    };
    const updateControls = () => {
      const total = pdfDoc ? pdfDoc.numPages : 1;
      if (pageEl) {
        pageEl.textContent = `Page ${pageNum} / ${total}`;
      }
      if (prevBtn) prevBtn.disabled = pageNum <= 1 || rendering;
      if (nextBtn) nextBtn.disabled = pageNum >= total || rendering;
      if (zoomInBtn) zoomInBtn.disabled = rendering;
      if (zoomOutBtn) zoomOutBtn.disabled = rendering;
      if (thumbList) {
        const items = thumbList.querySelectorAll(".thumb-item");
        items.forEach((item) => {
          const itemPage = Number(item.dataset.page ?? "0");
          item.classList.toggle("active", itemPage === pageNum);
        });
      }
    };
    const buildThumbnails = async () => {
      if (!pdfDoc || !thumbList) {
        return;
      }
      const doc = pdfDoc;
      thumbObserver?.disconnect();
      thumbObserver = null;
      thumbList.replaceChildren();
      const maxThumbWidth = 140;
      const renderScaleCap = doc.numPages > 80 ? 0.18 : doc.numPages > 40 ? 0.22 : 0.25;
      const renderingPages = /* @__PURE__ */ new Set();
      const renderThumbnailForItem = async (item, pageIndex) => {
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
            scale: Math.min(renderScaleCap, thumbScale)
          });
          previewCanvas.width = Math.floor(thumbViewport.width);
          previewCanvas.height = Math.floor(thumbViewport.height);
          const thumbContext = previewCanvas.getContext("2d", { alpha: false });
          if (thumbContext) {
            await thumbPage.render({
              canvasContext: thumbContext,
              viewport: thumbViewport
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
            rootMargin: "240px 0px"
          }
        );
      }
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
        if (pageIndex <= 8) {
          void renderThumbnailForItem(item, pageIndex);
        }
      }
      updateControls();
    };
    const renderLinkLayer = async (page, viewport) => {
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
          annotation.rect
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
    const renderPage = async (num) => {
      if (!pdfDoc || !context || !canvas || !pageStage || !linkLayer) {
        return;
      }
      rendering = true;
      updateControls();
      setStatus(`Rendering page ${num}...`);
      const page = await pdfDoc.getPage(num);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      pageStage.style.width = `${canvas.width}px`;
      pageStage.style.height = `${canvas.height}px`;
      linkLayer.style.width = `${canvas.width}px`;
      linkLayer.style.height = `${canvas.height}px`;
      await page.render({
        canvasContext: context,
        viewport
      }).promise;
      await renderLinkLayer(page, viewport);
      rendering = false;
      updateControls();
      setStatus("Ready");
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
    prevBtn?.addEventListener("click", async () => {
      if (pageNum <= 1) return;
      await queueRenderPage(pageNum - 1);
    });
    nextBtn?.addEventListener("click", async () => {
      if (!pdfDoc || pageNum >= pdfDoc.numPages) return;
      await queueRenderPage(pageNum + 1);
    });
    zoomInBtn?.addEventListener("click", async () => {
      scale = Math.min(3, scale + 0.15);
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
        stopAtErrors: true
      });
      pdfDoc = await loadingTask.promise;
      pageNum = 1;
      updateControls();
      void buildThumbnails();
      await renderPage(pageNum);
    } catch (error) {
      console.error(error);
      setStatus("Failed to load PDF. Open externally if needed.");
    }
  }
  void main();
})();
//# sourceMappingURL=viewer.js.map
