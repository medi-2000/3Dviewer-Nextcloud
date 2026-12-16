import hashlib
from pathlib import Path
import tempfile
import unittest

from PIL import Image
from render_ai8 import bounds, render


class PreviewTest(unittest.TestCase):
    def test_negative_coordinates_and_unfilled_stroke(self):
        with tempfile.TemporaryDirectory() as directory:
            p = Path(directory)
            source = p / "test.ai"
            source.write_bytes(b"%!PS-Adobe-3.0\n%%Creator: Adobe Illustrator(R) 8.0\n%%BoundingBox: -100 -50 100 50\n%%EndComments\n2 setlinewidth newpath -98 -48 moveto 98 -48 lineto 98 48 lineto -98 48 lineto closepath stroke showpage\n")
            before = hashlib.sha256(source.read_bytes()).digest()
            self.assertEqual(bounds(source), (-100, -50, 100, 50))
            for size in (128, 512):
                output = p / f"test-{size}.png"
                render(source, output, size)
                with Image.open(output) as image:
                    self.assertEqual(image.size, (size, size))
                    self.assertEqual(image.mode, "RGBA")
                    x0, y0, x1, y1 = image.getbbox()
                    self.assertLessEqual(abs(x0 + x1 - size), 2)
                    self.assertLessEqual(abs(y0 + y1 - size), 2)
                    self.assertEqual(image.getpixel((size//2, size//2))[3], 0)
                    self.assertGreater(x1-x0, size*0.8)
            self.assertEqual(hashlib.sha256(source.read_bytes()).digest(), before)
            with self.assertRaises(ValueError):
                render(source, source)


if __name__ == "__main__":
    unittest.main()
