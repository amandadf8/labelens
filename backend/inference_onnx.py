import ast
import base64
import json
import os
import threading
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image

from inference_common import symbol_category, symbol_name


BACKEND_DIR = Path(__file__).resolve().parent
MODELS_DIR = BACKEND_DIR / "models"
MEANING_PATH = BACKEND_DIR / "data" / "meaning.json"
DETECTION_MODEL_PATH = MODELS_DIR / "best_det.onnx"
CLASSIFICATION_MODEL_PATH = MODELS_DIR / "best_cls.onnx"
DETECTION_SIZE = 960
CLASSIFICATION_SIZE = 224
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_IMAGE_DIMENSION = 4000
MAX_IMAGE_PIXELS = 12_000_000
NMS_IOU_THRESHOLD = 0.7
MAX_DETECTIONS = 300
MAX_NMS_CANDIDATES = 30_000


def _positive_thread_count() -> int:
    value = os.getenv("ONNX_INTRA_OP_THREADS", "1")
    try:
        count = int(value)
    except ValueError as error:
        raise RuntimeError("ONNX_INTRA_OP_THREADS harus berupa integer.") from error
    if count < 1 or count > 4:
        raise RuntimeError("ONNX_INTRA_OP_THREADS harus berada di antara 1 dan 4.")
    return count


def _create_session(model_path: Path) -> ort.InferenceSession:
    if not model_path.is_file():
        raise FileNotFoundError(f"Model ONNX tidak ditemukan: {model_path.name}")

    options = ort.SessionOptions()
    options.intra_op_num_threads = _positive_thread_count()
    options.inter_op_num_threads = 1
    options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    options.enable_cpu_mem_arena = False
    options.enable_mem_pattern = False
    return ort.InferenceSession(
        str(model_path),
        sess_options=options,
        providers=["CPUExecutionProvider"],
    )


def _read_class_names(metadata: dict[str, str]) -> dict[int, str]:
    raw_names = metadata.get("names")
    if not raw_names:
        raise ValueError("Metadata model ONNX tidak memuat class mapping.")
    parsed = ast.literal_eval(raw_names)
    if isinstance(parsed, dict):
        names = {int(index): str(name) for index, name in parsed.items()}
    elif isinstance(parsed, (list, tuple)):
        names = {index: str(name) for index, name in enumerate(parsed)}
    else:
        raise ValueError("Format class mapping ONNX tidak didukung.")
    if sorted(names) != list(range(len(names))):
        raise ValueError("Index class mapping ONNX harus berurutan mulai dari nol.")
    return names


def _validate_static_input(
    session: ort.InferenceSession,
    expected_shape: list[int],
    task: str,
) -> tuple[str, str]:
    inputs = session.get_inputs()
    outputs = session.get_outputs()
    if len(inputs) != 1 or len(outputs) != 1:
        raise ValueError(f"Model ONNX {task} harus memiliki satu input dan satu output.")
    if inputs[0].shape != expected_shape:
        raise ValueError(
            f"Shape input {task} tidak sesuai: {inputs[0].shape}, "
            f"seharusnya {expected_shape}."
        )
    if inputs[0].type != "tensor(float)" or outputs[0].type != "tensor(float)":
        raise ValueError(f"Model ONNX {task} harus menggunakan tensor float.")
    return inputs[0].name, outputs[0].name


class LabelensInference:
    def __init__(self) -> None:
        with MEANING_PATH.open("r", encoding="utf-8") as meaning_file:
            self.meaning = json.load(meaning_file)

        self.detection_session = _create_session(DETECTION_MODEL_PATH)
        detection_metadata = self.detection_session.get_modelmeta().custom_metadata_map
        if detection_metadata.get("task") != "detect":
            raise ValueError("best_det.onnx bukan model deteksi.")
        self.detection_classes = _read_class_names(detection_metadata)
        self._detection_input, self._detection_output = _validate_static_input(
            self.detection_session,
            [1, 3, DETECTION_SIZE, DETECTION_SIZE],
            "deteksi",
        )
        output_shape = self.detection_session.get_outputs()[0].shape
        expected_output_shape = [1, 4 + len(self.detection_classes), 18_900]
        if output_shape != expected_output_shape:
            raise ValueError(
                f"Shape output deteksi tidak didukung: {output_shape}; "
                f"seharusnya {expected_output_shape}."
            )

        plastic_names = self.meaning.get("_plastic", {})
        self.classification_classes = {
            index: str(name) for index, name in enumerate(plastic_names)
        }
        self.classifier_session: ort.InferenceSession | None = None
        self._classifier_input: str | None = None
        self._classifier_output: str | None = None
        self._classifier_lock = threading.Lock()
        self._predict_lock = threading.Lock()

    def _load_classifier(self) -> ort.InferenceSession:
        if self.classifier_session is not None:
            return self.classifier_session
        with self._classifier_lock:
            if self.classifier_session is not None:
                return self.classifier_session

            session = _create_session(CLASSIFICATION_MODEL_PATH)
            metadata = session.get_modelmeta().custom_metadata_map
            if metadata.get("task") != "classify":
                raise ValueError("best_cls.onnx bukan model klasifikasi.")
            names = _read_class_names(metadata)
            if names != self.classification_classes:
                raise ValueError(
                    "Class mapping best_cls.onnx berbeda dari meaning.json."
                )
            input_name, output_name = _validate_static_input(
                session,
                [1, 3, CLASSIFICATION_SIZE, CLASSIFICATION_SIZE],
                "klasifikasi",
            )
            output_shape = session.get_outputs()[0].shape
            if output_shape != [1, len(names)]:
                raise ValueError(
                    f"Shape output klasifikasi tidak didukung: {output_shape}."
                )
            self.classifier_session = session
            self._classifier_input = input_name
            self._classifier_output = output_name
            return session

    def decode_image(self, image_bytes: bytes) -> np.ndarray:
        if not image_bytes:
            raise ValueError("Gambar kosong.")
        if len(image_bytes) > MAX_UPLOAD_BYTES:
            raise ValueError("Ukuran gambar maksimal adalah 10 MB.")

        image = cv2.imdecode(
            np.frombuffer(image_bytes, dtype=np.uint8),
            cv2.IMREAD_COLOR,
        )
        if image is None:
            raise ValueError("Format gambar tidak valid.")
        height, width = image.shape[:2]
        if max(height, width) > MAX_IMAGE_DIMENSION or height * width > MAX_IMAGE_PIXELS:
            raise ValueError("Dimensi gambar terlalu besar.")
        return image

    @staticmethod
    def _letterbox(image: np.ndarray) -> tuple[np.ndarray, float, int, int]:
        height, width = image.shape[:2]
        scale = min(DETECTION_SIZE / height, DETECTION_SIZE / width)
        resized_width = int(round(width * scale))
        resized_height = int(round(height * scale))
        resized = cv2.resize(
            image,
            (resized_width, resized_height),
            interpolation=cv2.INTER_LINEAR,
        )

        horizontal_pad = DETECTION_SIZE - resized_width
        vertical_pad = DETECTION_SIZE - resized_height
        left = int(round(horizontal_pad / 2 - 0.1))
        right = int(round(horizontal_pad / 2 + 0.1))
        top = int(round(vertical_pad / 2 - 0.1))
        bottom = int(round(vertical_pad / 2 + 0.1))
        padded = cv2.copyMakeBorder(
            resized,
            top,
            bottom,
            left,
            right,
            cv2.BORDER_CONSTANT,
            value=(114, 114, 114),
        )
        return padded, scale, left, top

    @staticmethod
    def _classification_tensor(bgr: np.ndarray) -> np.ndarray:
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        image = Image.fromarray(rgb)
        width, height = image.size
        if width <= height:
            resized = (CLASSIFICATION_SIZE, int(CLASSIFICATION_SIZE * height / width))
        else:
            resized = (int(CLASSIFICATION_SIZE * width / height), CLASSIFICATION_SIZE)
        image = image.resize(resized, Image.Resampling.BILINEAR)
        left = int(round((image.width - CLASSIFICATION_SIZE) / 2))
        top = int(round((image.height - CLASSIFICATION_SIZE) / 2))
        image = image.crop(
            (
                left,
                top,
                left + CLASSIFICATION_SIZE,
                top + CLASSIFICATION_SIZE,
            )
        )
        array = np.asarray(image, dtype=np.float32) / 255.0
        return np.ascontiguousarray(array.transpose(2, 0, 1)[None])

    def classify(self, bgr: np.ndarray, k: int) -> list[dict[str, Any]]:
        session = self._load_classifier()
        if self._classifier_input is None or self._classifier_output is None:
            raise RuntimeError("Input/output model klasifikasi belum siap.")
        tensor = self._classification_tensor(bgr)
        output = session.run(
            [self._classifier_output],
            {self._classifier_input: tensor},
        )[0][0]
        probabilities = np.asarray(output, dtype=np.float32)
        if (
            np.any(probabilities < 0)
            or np.any(probabilities > 1)
            or not np.isclose(float(probabilities.sum()), 1.0, atol=1e-4)
        ):
            shifted = probabilities - np.max(probabilities)
            exponentials = np.exp(shifted)
            probabilities = exponentials / exponentials.sum()

        count = min(max(k, 0), len(self.classification_classes))
        indices = np.argsort(-probabilities, kind="stable")[:count]
        plastic_meanings = self.meaning.get("_plastic", {})
        return [
            {
                "class": self.classification_classes[int(index)],
                "confidence": float(probabilities[index]),
                "meaning": plastic_meanings.get(
                    self.classification_classes[int(index)],
                    self.classification_classes[int(index)],
                ),
            }
            for index in indices
        ]

    @staticmethod
    def _nms(
        boxes: np.ndarray,
        scores: np.ndarray,
        class_ids: np.ndarray,
        confidence: float,
    ) -> np.ndarray:
        candidates = np.flatnonzero(scores > confidence)
        if candidates.size == 0:
            return candidates
        if candidates.size > MAX_NMS_CANDIDATES:
            order = np.argsort(-scores[candidates], kind="stable")[:MAX_NMS_CANDIDATES]
            candidates = candidates[order]

        candidate_boxes = boxes[candidates]
        candidate_scores = scores[candidates]
        candidate_classes = class_ids[candidates]
        offset_boxes = candidate_boxes + candidate_classes[:, None] * 7680
        xywh_boxes = [
            [
                float(box[0]),
                float(box[1]),
                float(box[2] - box[0]),
                float(box[3] - box[1]),
            ]
            for box in offset_boxes
        ]
        kept = cv2.dnn.NMSBoxes(
            xywh_boxes,
            candidate_scores.tolist(),
            score_threshold=float(confidence),
            nms_threshold=NMS_IOU_THRESHOLD,
            top_k=MAX_DETECTIONS,
        )
        if len(kept) == 0:
            return np.empty(0, dtype=np.int64)
        kept_indices = np.asarray(kept).reshape(-1)
        return candidates[kept_indices]

    def _detections(
        self,
        bgr: np.ndarray,
        confidence: float,
    ) -> tuple[list[dict[str, Any]], np.ndarray]:
        padded, scale, pad_x, pad_y = self._letterbox(bgr)
        rgb = cv2.cvtColor(padded, cv2.COLOR_BGR2RGB)
        tensor = np.ascontiguousarray(
            rgb.transpose(2, 0, 1)[None],
            dtype=np.float32,
        ) / 255.0
        output = self.detection_session.run(
            [self._detection_output],
            {self._detection_input: tensor},
        )[0]
        prediction = output[0].transpose(1, 0)
        boxes_xywh = prediction[:, :4]
        class_scores = prediction[:, 4:]
        class_ids = np.argmax(class_scores, axis=1)
        scores = class_scores[np.arange(len(class_scores)), class_ids]

        boxes = np.empty_like(boxes_xywh)
        boxes[:, 0] = boxes_xywh[:, 0] - boxes_xywh[:, 2] / 2
        boxes[:, 1] = boxes_xywh[:, 1] - boxes_xywh[:, 3] / 2
        boxes[:, 2] = boxes_xywh[:, 0] + boxes_xywh[:, 2] / 2
        boxes[:, 3] = boxes_xywh[:, 1] + boxes_xywh[:, 3] / 2
        valid = (boxes[:, 2] > boxes[:, 0]) & (boxes[:, 3] > boxes[:, 1])
        indices = self._nms(
            boxes[valid],
            scores[valid],
            class_ids[valid],
            confidence,
        )

        height, width = bgr.shape[:2]
        annotated = bgr.copy()
        detections = []
        for index in indices:
            box = boxes[valid][index].copy()
            box[[0, 2]] = np.clip((box[[0, 2]] - pad_x) / scale, 0, width)
            box[[1, 3]] = np.clip((box[[1, 3]] - pad_y) / scale, 0, height)
            x1, y1, x2, y2 = (int(value) for value in box)
            class_id = int(class_ids[valid][index])
            class_name = self.detection_classes[class_id]
            score = float(scores[valid][index])
            detection = {
                "class": class_name,
                "name": symbol_name(class_name),
                "category": symbol_category(class_name),
                "confidence": score,
                "meaning": self.meaning.get(class_name, class_name),
                "bbox": {"x1": x1, "y1": y1, "x2": x2, "y2": y2},
                "plastic": None,
            }
            if class_name == "recycle":
                crop = bgr[max(y1, 0):y2, max(x1, 0):x2]
                if crop.size:
                    plastic = self.classify(crop, k=1)
                    detection["plastic"] = plastic[0] if plastic else None
            detections.append(detection)
            self._draw_detection(annotated, (x1, y1, x2, y2), class_name, score)

        return detections, annotated

    @staticmethod
    def _draw_detection(
        image: np.ndarray,
        box: tuple[int, int, int, int],
        class_name: str,
        confidence: float,
    ) -> None:
        x1, y1, x2, y2 = box
        color = (54, 145, 245)
        cv2.rectangle(image, (x1, y1), (x2, y2), color, 2)
        label = f"{class_name} {confidence:.2f}"
        (text_width, text_height), baseline = cv2.getTextSize(
            label,
            cv2.FONT_HERSHEY_SIMPLEX,
            0.5,
            1,
        )
        label_top = max(y1, text_height + baseline + 4)
        cv2.rectangle(
            image,
            (x1, label_top - text_height - baseline - 4),
            (x1 + text_width + 4, label_top),
            color,
            cv2.FILLED,
        )
        cv2.putText(
            image,
            label,
            (x1 + 2, label_top - baseline - 2),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.5,
            (255, 255, 255),
            1,
            cv2.LINE_AA,
        )

    def predict(
        self,
        image_bytes: bytes,
        conf: float = 0.25,
        force_plastic: bool = False,
    ) -> dict[str, Any]:
        bgr = self.decode_image(image_bytes)

        with self._predict_lock:
            if force_plastic:
                whole_image_predictions = self.classify(bgr, k=3)
                detections: list[dict[str, Any]] = []
                annotated = bgr
                mode = "plastic"
            else:
                detections, annotated = self._detections(bgr, conf)
                mode = "detection"
                whole_image_predictions = (
                    self.classify(bgr, k=3) if not detections else []
                )

        encoded, jpeg = cv2.imencode(".jpg", annotated)
        if not encoded:
            raise RuntimeError("Gambar hasil inference tidak dapat dienkode.")
        base64_image = base64.b64encode(jpeg.tobytes()).decode("ascii")
        return {
            "success": True,
            "mode": mode,
            "total_detections": len(detections),
            "detections": detections,
            "plastic_predictions": whole_image_predictions,
            "annotated_image": f"data:image/jpeg;base64,{base64_image}",
        }
