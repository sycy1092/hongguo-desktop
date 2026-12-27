"""Regression tests for the v5 playback identity fix (upstream 1.5.44).

The registration response carries `klink_egdi`; the model endpoint answers
HTTP 200 with an empty body once the anonymous device has streamed without it.
"""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "service"))
sys.path.insert(0, str(ROOT / "service" / "vendor" / "phone"))
import phone_account_device as device  # noqa: E402


def response(**extra):
    value = {"device_id": "6011000001", "install_id": "6101000001", "device_token": "tok"}
    value.update(extra)
    return json.dumps(value).encode()


def state(params_extra=None):
    params = {"aid": "8662", "device_id": "6011000001", "iid": "6101000001", "cdid": "cdid-1",
              "device_type": "23127PN0CC", "device_brand": "xiaomi", "os_version": "14", "os_api": "34",
              "dpi": "460", "resolution": "1200*2670", "channel": "xiaomi_8662_64", "app_name": "novelread"}
    params.update(params_extra or {})
    return {"schema": 1, "params": params, "device_token": "tok", "cookies": {}, "user_agent": "ua"}


class RegistrationKlinkTests(unittest.TestCase):
    def test_parse_identity_keeps_klink_egdi(self):
        identity = device.parse_identity(response(klink_egdi="abcDEF123_-"))
        self.assertEqual(identity["klink_egdi"], "abcDEF123_-")
        self.assertEqual(identity["device_id"], "6011000001")

    def test_missing_klink_is_kept_empty_for_legacy_responses(self):
        identity = device.parse_identity(response())
        self.assertEqual(identity.get("klink_egdi", ""), "")

    def test_bad_klink_is_rejected(self):
        for bad in (123, "has space", "x" * 257, "中文"):
            with self.subTest(bad=bad):
                with self.assertRaises(device.InitializationError):
                    device.parse_identity(response(klink_egdi=bad))

    def test_load_context_accepts_and_validates_klink_egdi(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "device.dpapi"
            good = state({"klink_egdi": "abcDEF123"})
            path.write_bytes(device.dpapi(json.dumps(good).encode()))
            self.assertEqual(device.load_context(path)["params"]["klink_egdi"], "abcDEF123")

            legacy = state()
            path.write_bytes(device.dpapi(json.dumps(legacy).encode()))
            self.assertNotIn("klink_egdi", device.load_context(path)["params"])

            bad = state({"klink_egdi": "bad\nvalue"})
            path.write_bytes(device.dpapi(json.dumps(bad).encode()))
            with self.assertRaises(device.InitializationError):
                device.load_context(path)


class PlaybackRequestQueryTests(unittest.TestCase):
    def test_model_base_url_carries_klink_egdi_and_is_ready_for_the_native_signer(self):
        from vendor.phone import phone_playback_request_v5 as request

        context = {"params": state({"klink_egdi": "abcDEF123"})["params"], "cookies": {}}
        url, headers, body = request.build_playback_v5(context, "2345678901", 1700000000000)
        self.assertIn("klink_egdi=abcDEF123", url)
        self.assertIn("version_code=74732", url)
        self.assertNotIn("ts=", url)
        self.assertNotIn("_rticket", url)
        self.assertEqual(headers["Content-Encoding"], "gzip")
        self.assertEqual(body[:2], b"\x1f\x8b")

        without = {"params": state()["params"], "cookies": {}}
        plain_url, _, _ = request.build_playback_v5(without, "2345678901", 1700000000000)
        self.assertNotIn("klink_egdi", plain_url)


class LegacyDeviceMigrationTests(unittest.TestCase):
    def setUp(self):
        import provider  # noqa: F401  ensures package import works
        from vendor import playback_v5  # noqa: F401  puts vendor/phone on sys.path
        self.provider = provider

    def test_legacy_device_is_rotated_to_one_with_klink_and_backed_up(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            path = folder / "playback-spare.dpapi"
            path.write_bytes(device.dpapi(json.dumps(state()).encode()))
            (folder / "playback-spare.attempt.json").write_text('{"status":"registered","time":1}', encoding="utf-8")
            (folder / "playback-sdk-v5.dpapi").write_bytes(b"old-session")
            new_state = state({"klink_egdi": "newKlink"})

            def fake_initialize(target):
                target.write_bytes(device.dpapi(json.dumps(new_state).encode()))

            with mock.patch.object(device, "initialize", side_effect=fake_initialize):
                upgraded = self.provider.Provider._upgrade_legacy_v5_device(None, path, state())
            self.assertEqual(upgraded["params"]["klink_egdi"], "newKlink")
            self.assertEqual(device.load_context(path)["params"]["klink_egdi"], "newKlink")
            backups = list(folder.glob("playback-spare.legacy-*"))
            self.assertEqual(len(backups), 1)
            self.assertTrue((backups[0] / "playback-spare.dpapi").is_file())
            self.assertTrue((backups[0] / "playback-sdk-v5.dpapi").is_file())
            self.assertFalse((folder / "playback-sdk-v5.dpapi").exists())

    def test_failed_registration_restores_the_old_device_and_sets_cooldown(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            path = folder / "playback-spare.dpapi"
            legacy = state()
            path.write_bytes(device.dpapi(json.dumps(legacy).encode()))
            (folder / "playback-spare.attempt.json").write_text('{"status":"registered","time":1}', encoding="utf-8")
            (folder / "playback-sdk-v5.dpapi").write_bytes(b"old-session")

            def fail_initialize(target):
                target.write_text("junk", encoding="utf-8")
                raise device.InitializationError("registration-http-rejected")

            with mock.patch.object(device, "initialize", side_effect=fail_initialize):
                result = self.provider.Provider._upgrade_legacy_v5_device(None, path, legacy)
            self.assertIsNone(result)
            self.assertEqual(device.load_context(path)["params"]["device_id"], "6011000001")
            self.assertEqual((folder / "playback-sdk-v5.dpapi").read_bytes(), b"old-session")
            self.assertEqual((folder / "playback-spare.attempt.json").read_text(encoding="utf-8"),
                             '{"status":"registered","time":1}')
            self.assertTrue((folder / "playback-spare.klink-retry.json").is_file())
            self.assertEqual(list(folder.glob("playback-spare.legacy-*")), [])


if __name__ == "__main__":
    unittest.main()
