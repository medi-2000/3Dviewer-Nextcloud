from pathlib import Path
import tempfile
import unittest

from PIL import Image
from worker import process_one

FIXTURE = b"%!PS-Adobe-3.0\n%%Creator: Adobe Illustrator(R) 8.0\n%%BoundingBox: -100 -50 100 50\n%%EndComments\n2 setlinewidth newpath -98 -48 moveto 98 -48 lineto 98 48 lineto -98 48 lineto closepath stroke showpage\n"


class WorkerTest(unittest.TestCase):
    def test_job_lifecycle(self):
        with tempfile.TemporaryDirectory() as directory:
            p = Path(directory)
            base = "a" * 32 + "-transparent"
            source = p / (base + ".ps")
            source.write_bytes(FIXTURE)
            self.assertTrue(process_one(p))
            self.assertFalse(source.exists())
            with Image.open(p / (base + ".png")) as im:
                self.assertEqual(im.size, (512, 512))
                self.assertEqual(im.mode, "RGBA")
            self.assertFalse(process_one(p))

    def test_rejects_non_postscript_and_symlinks(self):
        with tempfile.TemporaryDirectory() as directory:
            p = Path(directory)
            base = "b" * 32 + "-white"
            (p / (base + ".ps")).write_bytes(b"not PostScript")
            self.assertTrue(process_one(p))
            self.assertTrue((p / (base + ".error")).exists())
            self.assertFalse((p / (base + ".png")).exists())
            other = p / "untouched.txt"
            other.write_bytes(FIXTURE)
            base = "c" * 32 + "-white"
            (p / (base + ".ps")).symlink_to(other)
            self.assertTrue(process_one(p))
            self.assertEqual(other.read_bytes(), FIXTURE)
            self.assertFalse((p / (base + ".png")).exists())


if __name__ == "__main__":
    unittest.main()
