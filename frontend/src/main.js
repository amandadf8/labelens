import "./style.css";
import { createStore } from "./store.js";
import { checkBackend, getSymbols, predictSymbol } from "./api.js";
import { gsap } from "gsap";

const $ = id => document.getElementById(id);
const world = createStore($("store-world"));
const camera = $("camera");
const imagePreview = $("image-preview");
const placeholder = $("camera-placeholder");
const fileInput = $("file-input");
const detectButton = $("detect-btn");
const navMenu = $("nav-menu");
const scannerModal = $("scanner-modal");
const scannerCloseButton = $("scanner-close");
let cameraStream = null;
let cameraRequestId = 0;
let capturedImage = null;
let capturedFile = null;
let latestRequestId = 0;
let heroVisible = false;
let scannerIsOpen = false;
let scannerIsClosing = false;
let scannerOpener = null;

const storeObserver = new IntersectionObserver(([entry]) => {
  heroVisible = entry.isIntersecting;
  document.body.classList.toggle("world-visible", heroVisible || scannerIsOpen);
  if (!scannerIsOpen) world.setActive(heroVisible);
}, { threshold: 0.01 });
storeObserver.observe($("home"));

function openScanner(event) {
  if (scannerModal.open || scannerIsClosing) return;

  scannerOpener = event.currentTarget;
  scannerModal.showModal();
  scannerIsOpen = true;
  document.documentElement.classList.add("scanner-open");
  document.body.classList.add("world-visible");
  world.setActive(true);
  scannerCloseButton.focus({ preventScroll: true });

  gsap.killTweensOf(scannerModal);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    gsap.set(scannerModal, { opacity: 1, scale: 1 });
  } else {
    gsap.fromTo(
      scannerModal,
      { opacity: 0, scale: 0.96 },
      { opacity: 1, scale: 1, duration: 0.28, ease: "power2.out" }
    );
  }
}

function closeScanner() {
  if (!scannerModal.open || scannerIsClosing) return;
  scannerIsClosing = true;

  const finishClose = () => {
    scannerModal.close();
    gsap.set(scannerModal, { clearProps: "opacity,scale,transform" });
    scannerIsClosing = false;
    scannerIsOpen = false;
    document.documentElement.classList.remove("scanner-open");
    stopCamera();
    if (!capturedImage) placeholder.style.display = "flex";
    document.body.classList.toggle("world-visible", heroVisible);
    world.setActive(heroVisible);
    if (scannerOpener?.isConnected) scannerOpener.focus({ preventScroll: true });
  };

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    finishClose();
  } else {
    gsap.to(scannerModal, {
      opacity: 0,
      scale: 0.98,
      duration: 0.18,
      ease: "power2.in",
      onComplete: finishClose
    });
  }
}

document.querySelectorAll(".js-open-scanner").forEach(button => {
  button.addEventListener("click", openScanner);
});
scannerCloseButton.addEventListener("click", closeScanner);
scannerModal.addEventListener("cancel", event => {
  event.preventDefault();
  closeScanner();
});
window.addEventListener("keydown", event => {
  if (event.key === "Escape" && scannerModal.open) {
    event.preventDefault();
    closeScanner();
  }
});
scannerModal.addEventListener("click", event => {
  if (event.target === scannerModal) closeScanner();
});

const mobileMenuToggle = $("mobile-menu-toggle");
mobileMenuToggle.addEventListener("click", () => {
  const isOpen = navMenu.classList.toggle("open");
  mobileMenuToggle.setAttribute("aria-expanded", String(isOpen));
  mobileMenuToggle.setAttribute("aria-label", isOpen ? "Tutup navigasi" : "Buka navigasi");
});
navMenu.querySelectorAll("a").forEach(link => {
  link.addEventListener("click", () => {
    navMenu.classList.remove("open");
    mobileMenuToggle.setAttribute("aria-expanded", "false");
    mobileMenuToggle.setAttribute("aria-label", "Buka navigasi");
  });
});

function stopCamera() {
  cameraRequestId++;
  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
  }
  camera.srcObject = null;
  camera.style.display = "none";
  if (!capturedImage) placeholder.style.display = "flex";
}

function showImage(dataURL, file) {
  latestRequestId++;
  capturedImage = dataURL;
  capturedFile = file;
  detectButton.disabled = false;
  detectButton.innerHTML = "Identifikasi Simbol <span>→</span>";
  $("scan-again").hidden = true;
  stopCamera();
  imagePreview.src = dataURL;
  imagePreview.style.display = "block";
  placeholder.style.display = "none";
  $("result-title").textContent = "Gambar siap dipindai";
  $("result-count").textContent = "—";
  $("result-description").innerHTML =
    '<div class="result-empty"><span>✳</span><p>Gambar telah dimuat. Mulai identifikasi untuk melihat simbol dan artinya.</p></div>';
  $("result-status").textContent = "Gambar berhasil dimuat";
}

$("open-camera").addEventListener("click", async () => {
  stopCamera();
  const requestId = ++cameraRequestId;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    if (requestId !== cameraRequestId || !scannerModal.open) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    cameraStream = stream;
    camera.srcObject = cameraStream;
    camera.style.display = "block";
    imagePreview.style.display = "none";
    placeholder.style.display = "none";
    capturedImage = null;
    capturedFile = null;
    $("result-status").textContent = "Kamera aktif. Arahkan ke simbol produk.";
  } catch (error) {
    if (requestId !== cameraRequestId) return;
    $("result-status").textContent = "Kamera tidak dapat diakses. Coba unggah foto.";
    console.error(error);
  }
});

$("capture-image").addEventListener("click", () => {
  if (!cameraStream || !camera.videoWidth) {
    $("result-status").textContent = "Aktifkan kamera terlebih dahulu.";
    return;
  }
  const canvas = $("capture-canvas");
  canvas.width = camera.videoWidth;
  canvas.height = camera.videoHeight;
  canvas.getContext("2d").drawImage(camera, 0, 0);
  canvas.toBlob(blob => {
    if (!blob) {
      $("result-status").textContent = "Gambar kamera tidak dapat disimpan.";
      return;
    }
    const file = new File([blob], "labelens-capture.jpg", { type: "image/jpeg" });
    showImage(URL.createObjectURL(blob), file);
  }, "image/jpeg", 0.9);
});

$("upload-image").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", event => {
  const file = event.target.files[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    $("result-status").textContent = "File harus berupa gambar.";
    fileInput.value = "";
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    $("result-status").textContent = "Ukuran gambar maksimal 10 MB.";
    fileInput.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => showImage(reader.result, file);
  reader.onerror = () => {
    $("result-status").textContent = "Gambar tidak dapat dibaca.";
  };
  reader.readAsDataURL(file);
  fileInput.value = "";
});

$("confidence-input").addEventListener("input", event => {
  $("confidence-value").textContent = `${event.target.value}%`;
});

function addParagraph(parent, text, className = "") {
  const paragraph = document.createElement("p");
  if (className) paragraph.className = className;
  paragraph.textContent = text;
  parent.appendChild(paragraph);
}

function addConfidence(parent, confidence) {
  const percent = Math.round(confidence * 100);
  const row = document.createElement("div");
  row.className = "confidence-row";
  const label = document.createElement("span");
  label.textContent = `${percent}%`;
  const bar = document.createElement("div");
  bar.className = "confidence-bar";
  const fill = document.createElement("span");
  fill.style.width = `${percent}%`;
  bar.appendChild(fill);
  row.append(label, bar);
  parent.appendChild(row);
}

function renderDetectionResults(payload) {
  if (payload.annotated_image) {
    imagePreview.src = payload.annotated_image;
    imagePreview.style.display = "block";
  }

  const description = $("result-description");
  description.replaceChildren();
  const count = payload.total_detections || 0;
  $("result-count").textContent = payload.mode === "plastic" ? "TOP 3" : String(count).padStart(2, "0");

  if (payload.mode === "plastic") {
    $("result-title").textContent = "Kemungkinan jenis plastik";
    addParagraph(description, "Mode close-up: klasifikasi dilakukan pada seluruh gambar, tanpa deteksi simbol.", "result-explainer");
    payload.plastic_predictions.forEach(item => {
      const card = document.createElement("article");
      card.className = "detection-card";
      const heading = document.createElement("h4");
      heading.textContent = item.class;
      card.appendChild(heading);
      addConfidence(card, item.confidence);
      addParagraph(card, item.meaning);
      description.appendChild(card);
    });
  } else if (!count) {
    $("result-title").textContent = "Simbol tidak ditemukan";
    addParagraph(description, "Detektor tidak menemukan simbol yang didukung pada gambar.", "empty-result");
    if (payload.plastic_predictions?.length) {
      const fallback = document.createElement("div");
      fallback.className = "fallback-result";
      const heading = document.createElement("h4");
      heading.textContent = "Kemungkinan klasifikasi plastik";
      fallback.appendChild(heading);
      addParagraph(fallback, "Hasil berikut adalah kemungkinan dari seluruh gambar, bukan simbol yang terkonfirmasi.");
      payload.plastic_predictions.forEach(item => {
        const row = document.createElement("article");
        row.className = "fallback-item";
        const name = document.createElement("strong");
        name.textContent = item.class;
        row.appendChild(name);
        addConfidence(row, item.confidence);
        addParagraph(row, item.meaning);
        fallback.appendChild(row);
      });
      description.appendChild(fallback);
    }
  } else {
    $("result-title").textContent = `${count} simbol ditemukan`;
    payload.detections.forEach(item => {
      const card = document.createElement("article");
      card.className = "detection-card";
      const category = document.createElement("span");
      category.className = "detection-category";
      category.textContent = item.category;
      card.appendChild(category);
      const heading = document.createElement("h4");
      heading.textContent = item.name;
      card.appendChild(heading);
      addConfidence(card, item.confidence);
      addParagraph(card, item.meaning);
      if (item.plastic) {
        const plastic = document.createElement("div");
        plastic.className = "plastic-note";
        addParagraph(plastic, `Klasifikasi plastik: ${item.plastic.class}`);
        addConfidence(plastic, item.plastic.confidence);
        addParagraph(plastic, item.plastic.meaning);
        card.appendChild(plastic);
      }
      description.appendChild(card);
    });
  }

  $("result-status").textContent = "Inference selesai";
  $("scan-again").hidden = false;
}

detectButton.addEventListener("click", async () => {
  if (!capturedImage || !capturedFile) {
    $("result-status").textContent = "Ambil atau unggah foto terlebih dahulu.";
    return;
  }

  const requestId = ++latestRequestId;
  detectButton.disabled = true;
  detectButton.textContent = "Menganalisis gambar...";
  $("result-title").textContent = "Sedang mengenali simbol";
  $("result-count").textContent = "…";
  $("result-status").textContent = "Memproses dengan model YOLO...";
  $("result-description").innerHTML =
    '<div class="result-loading"><span></span><p>Menganalisis gambar…</p></div>';

  try {
    const confidence = Number($("confidence-input").value) / 100;
    const payload = await predictSymbol(
      capturedFile,
      confidence,
      $("force-plastic").checked,
      (message) => {
        if (requestId === latestRequestId) {
          $("result-status").textContent = message;
        }
      }
    );
    if (requestId === latestRequestId) renderDetectionResults(payload);
  } catch (error) {
    if (requestId === latestRequestId) {
      $("result-title").textContent = "Pemindaian belum berhasil";
      $("result-count").textContent = "!";
      $("result-status").textContent = "Periksa koneksi, lalu coba lagi.";
      $("result-description").textContent = error.message;
    }
  } finally {
    if (requestId === latestRequestId) {
      detectButton.disabled = false;
      detectButton.innerHTML = "Identifikasi Simbol <span>→</span>";
    }
  }
});

$("scan-again").addEventListener("click", () => {
  capturedImage = null;
  capturedFile = null;
  latestRequestId++;
  imagePreview.removeAttribute("src");
  imagePreview.style.display = "none";
  placeholder.style.display = "block";
  $("result-title").textContent = "Siap memindai label";
  $("result-count").textContent = "—";
  $("result-status").textContent = "Menunggu gambar";
  $("result-description").innerHTML =
    '<div class="result-empty"><span>✳</span><p>Deteksi, arti simbol, dan confidence akan muncul di sini.</p></div>';
  $("scan-again").hidden = true;
});

async function updateBackendStatus() {
  const status = $("backend-status");
  const showWaking = () => {
    status.classList.remove("online", "offline");
    status.lastChild.textContent = "Backend sedang diaktifkan";
  };
  try {
    await checkBackend(showWaking);
    status.classList.add("online");
    status.classList.remove("offline");
    status.lastChild.textContent = "Backend terhubung";
    await getSymbols(showWaking);
  } catch {
    status.classList.add("offline");
    status.classList.remove("online");
    status.lastChild.textContent = "Backend belum merespons";
  }
}

window.addEventListener("beforeunload", stopCamera);
updateBackendStatus();
