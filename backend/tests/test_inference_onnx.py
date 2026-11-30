import base64
import unittest
from pathlib import Path

import cv2
import numpy as np

from inference_onnx import LabelensInference, MAX_IMAGE_DIMENSION, MAX_UPLOAD_BYTES


class LabelensOnnxInferenceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.engine = LabelensInference()
        cls.image_path = (
            Path(__file__).resolve().parents[2]
            / "frontend"
            / "src"
            / "assets"
            / "hero.png"
        )
        cls.image_bytes = cls.image_path.read_bytes()

    def test_detector_preserves_response_contract(self) -> None:
        result = self.engine.predict(self.image_bytes)

        self.assertEqual(
            set(result),
            {
                "success",
                "mode",
                "total_detections",
                "detections",
                "plastic_predictions",
                "annotated_image",
            },
        )
        self.assertTrue(result["success"])
        self.assertEqual(result["mode"], "detection")
        self.assertEqual(result["total_detections"], len(result["detections"]))
        encoded = result["annotated_image"].split(",", 1)[1]
        decoded = cv2.imdecode(
            np.frombuffer(base64.b64decode(encoded), dtype=np.uint8),
            cv2.IMREAD_COLOR,
        )
        self.assertIsNotNone(decoded)

    def test_force_plastic_uses_lazy_classifier(self) -> None:
        self.assertIsNone(self.engine.classifier_session)

        result = self.engine.predict(self.image_bytes, force_plastic=True)

        self.assertEqual(result["mode"], "plastic")
        self.assertEqual(result["detections"], [])
        self.assertEqual(len(result["plastic_predictions"]), 3)
        self.assertIsNotNone(self.engine.classifier_session)
        confidences = [
            item["confidence"] for item in result["plastic_predictions"]
        ]
        self.assertEqual(confidences, sorted(confidences, reverse=True))
        self.assertTrue(all(0 <= confidence <= 1 for confidence in confidences))
        self.assertLessEqual(sum(confidences), 1)

    def test_no_detections_returns_whole_image_fallback(self) -> None:
        image = np.zeros((512, 512, 3), dtype=np.uint8)
        encoded, image_bytes = cv2.imencode(".png", image)
        self.assertTrue(encoded)

        result = self.engine.predict(image_bytes.tobytes())

        self.assertEqual(result["total_detections"], 0)
        self.assertEqual(len(result["plastic_predictions"]), 3)

    def test_rejects_oversized_upload_and_dimensions(self) -> None:
        with self.assertRaisesRegex(ValueError, "maksimal"):
            self.engine.decode_image(b"x" * (MAX_UPLOAD_BYTES + 1))

        image = np.zeros((1, MAX_IMAGE_DIMENSION + 1, 3), dtype=np.uint8)
        encoded, image_bytes = cv2.imencode(".png", image)
        self.assertTrue(encoded)
        with self.assertRaisesRegex(ValueError, "Dimensi"):
            self.engine.decode_image(image_bytes.tobytes())


if __name__ == "__main__":
    unittest.main()
