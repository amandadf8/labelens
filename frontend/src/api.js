const BASE_URL =
  (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

export async function checkBackend() {
  const response = await fetch(`${BASE_URL}/health`);
  if (!response.ok) {
    throw new Error("Backend tidak dapat dijangkau.");
  }
  return response.json();
}

export async function getSymbols() {
  const response = await fetch(`${BASE_URL}/symbols`);
  if (!response.ok) {
    throw new Error("Katalog simbol tidak dapat dimuat.");
  }
  return response.json();
}

export async function predictSymbol(file, conf = 0.25, forcePlastic = false) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("conf", String(conf));
  formData.append("force_plastic", String(forcePlastic));

  const response = await fetch(`${BASE_URL}/predict`, {
    method: "POST",
    body: formData,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.detail || "Inference gagal dijalankan.");
  }
  return payload;
}
