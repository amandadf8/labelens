# Labelens

Labelens adalah website edukasi pengenalan simbol pada produk sehari-hari. Miniatur 3D Everyday Store menghadirkan aktivitas toko yang berjalan otomatis, sementara pengunjung dapat mempelajari manfaat Labelens dan memindai label melalui backend YOLO.

## Struktur

- `backend/app.py`: entry point FastAPI
- `backend/inference.py`: pipeline inference YOLO
- `backend/gradio_demo.py`: aplikasi Gradio asli
- `backend/models/`: bobot deteksi dan klasifikasi
- `backend/data/meaning.json`: nama dan arti simbol
- `frontend/src/main.js`: scene, navigasi, dan scanner
- `frontend/src/api.js`: koneksi ke FastAPI

## Pengalaman frontend

Website terdiri dari Hero Everyday Store, Tentang Labelens, Cara Kerja, LabelScan Station, dan footer. Animasi karakter, produk pemindai, serta cahaya pemindai berjalan otomatis di dalam toko 3D. Scanner tetap menggunakan integrasi FastAPI untuk deteksi simbol dan klasifikasi plastik. Ringkasan model mencakup 24 kelas simbol dalam empat kategori dan delapan kelas klasifikasi plastik.

## Menjalankan

Backend:

```powershell
cd backend
.\venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000 --reload
```

Frontend:

```powershell
cd frontend
npm run dev -- --host 127.0.0.1
```

Gradio:

```powershell
cd backend
.\venv\Scripts\python.exe gradio_demo.py
```

## Pipeline

Gambar diproses dengan deteksi YOLO pada ukuran 960 dan confidence default 0.25. Jika ikon `recycle` terdeteksi, crop bounding box diklasifikasikan dengan model klasifikasi plastik pada ukuran 224 dan diambil Top-1. Jika tidak ada simbol terdeteksi, backend mengembalikan kemungkinan klasifikasi plastik Top-3 dari seluruh gambar sebagai fallback.

## API

- `GET /`
- `GET /health`
- `GET /symbols`
- `POST /predict` multipart: `file`, `conf=0.25`, `force_plastic=false`

## Batasan

- Model tidak membaca angka dari simbol PAO.
- Fallback plastik adalah kemungkinan klasifikasi, bukan deteksi simbol yang terkonfirmasi.
- Hanya simbol yang tersedia pada model dan `meaning.json` yang dapat dilaporkan.

## Deployment Render Free dan Vercel

`backend/inference.py` tetap menjadi engine lokal berbasis Ultralytics. Untuk Render,
`render.yaml` memilih `INFERENCE_ENGINE=onnx` dan memakai `requirements-render.txt`;
engine ONNX menggunakan CPU saja, satu worker, satu inference aktif, dan satu thread
intra-op secara default. `best_cls.onnx` diekspor dari `best_cls.pt`; kedua bobot
PyTorch asli tetap tersedia untuk development lokal.

Model deteksi ONNX yang tersedia memakai input statis `1x3x960x960`, sehingga inference
ONNX memakai letterbox persegi. Untuk menyamakan perbandingan dengan PyTorch gunakan
`rect=False`; inferensi PyTorch default dengan letterbox persegi panjang dapat memberi
bbox atau confidence sedikit berbeda pada gambar non-persegi.

Di Render, gunakan konfigurasi Blueprint dari `render.yaml` (root directory
`backend`, instance Free). Isi `ALLOWED_ORIGINS` dengan origin frontend Vercel yang
sebenarnya, misalnya `https://labelens.vercel.app` tanpa path atau slash akhir.
Health check menggunakan `/health`.

Di Vercel, atur environment variable `VITE_API_URL` ke URL layanan Render, misalnya
`https://labelens-backend.onrender.com`. Frontend tetap memakai
`http://127.0.0.1:8000` sebagai fallback development dan akan memberi tahu pengguna
serta mencoba ulang ketika layanan Render sedang cold start. Variabel
`VITE_API_BASE_URL` lama masih didukung untuk kompatibilitas.
