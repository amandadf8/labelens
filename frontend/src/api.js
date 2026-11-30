const BASE_URL =
  (
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    "http://127.0.0.1:8000"
  ).replace(/\/$/, "");

const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 8000, 8000, 8000];
const REQUEST_TIMEOUT_MS = 12000;
const COLD_START_MESSAGE =
  "Backend Render sedang diaktifkan. Mohon tunggu beberapa saat...";

const delay = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

async function fetchWithColdStart(url, options = {}, onWaking) {
  let lastError;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      if (
        response.ok ||
        ![502, 503, 504].includes(response.status) ||
        attempt === RETRY_DELAYS_MS.length
      ) {
        return response;
      }
      await response.body?.cancel();
      lastError = new Error(`Backend sementara merespons HTTP ${response.status}.`);
    } catch (error) {
      lastError = error;
      if (attempt === RETRY_DELAYS_MS.length) break;
    } finally {
      clearTimeout(timeout);
    }

    onWaking?.(COLD_START_MESSAGE);
    await delay(RETRY_DELAYS_MS[attempt]);
  }

  throw new Error(
    "Backend belum merespons setelah dicoba beberapa kali. Server Render Free mungkin masih dinyalakan; silakan coba lagi.",
    { cause: lastError }
  );
}

export async function checkBackend(onWaking) {
  const response = await fetchWithColdStart(`${BASE_URL}/health`, {}, onWaking);
  if (!response.ok) {
    throw new Error("Backend tidak dapat dijangkau.");
  }
  return response.json();
}

export async function getSymbols(onWaking) {
  const response = await fetchWithColdStart(`${BASE_URL}/symbols`, {}, onWaking);
  if (!response.ok) {
    throw new Error("Katalog simbol tidak dapat dimuat.");
  }
  return response.json();
}

export async function predictSymbol(
  file,
  conf = 0.25,
  forcePlastic = false,
  onWaking
) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("conf", String(conf));
  formData.append("force_plastic", String(forcePlastic));

  const response = await fetchWithColdStart(
    `${BASE_URL}/predict`,
    {
      method: "POST",
      body: formData,
    },
    onWaking
  );

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.detail || "Inference gagal dijalankan.");
  }
  return payload;
}
