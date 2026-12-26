import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "service"))
from provider import RequestCache  # noqa: E402


class RequestDiskCacheTests(unittest.TestCase):
    def test_success_survives_restart_and_refresh_clears_it(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "request-disk-cache.json"
            calls = []
            first = RequestCache(disk_path=path)
            value = first.get(("detail", "123"), 60, lambda: calls.append(1) or {"items": [1, 2]}, disk_ttl=3600)
            self.assertEqual(value, {"items": [1, 2]})
            self.assertEqual(calls, [1])
            self.assertTrue(path.is_file())

            restarted = RequestCache(disk_path=path)
            calls.clear()
            again = restarted.get(("detail", "123"), 60, lambda: calls.append(1) or {"items": []}, disk_ttl=3600)
            self.assertEqual(again, {"items": [1, 2]})
            self.assertEqual(calls, [])

            restarted.invalidate(("detail", "123"))
            fresh = restarted.get(("detail", "123"), 60, lambda: calls.append(1) or {"items": [3]}, disk_ttl=3600)
            self.assertEqual(fresh, {"items": [3]})
            self.assertEqual(calls, [1])

    def test_ttl_none_and_failed_loaders_are_not_persisted(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "request-disk-cache.json"
            cache = RequestCache(disk_path=path)
            calls = []
            cache.get(("search", "x"), 60, lambda: calls.append(1) or {"items": [1]})
            self.assertFalse(path.exists())

            def fail():
                raise RuntimeError("upstream down")
            with self.assertRaises(RuntimeError):
                cache.get(("rank", "hot", "short_play"), 60, fail, disk_ttl=3600)
            restarted = RequestCache(disk_path=path)
            self.assertEqual(restarted.disk, {})


if __name__ == "__main__":
    unittest.main()
