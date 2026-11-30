"""
Unit and Integration Tests for Hardware Communication Layer (Phase 1)
"""
import time
import pytest

from backend.app.hardware.base import ReadingUnit, ScaleStatus, NormalizedReading
from backend.app.hardware.parsers import ScaleMessageParser
from backend.app.hardware.stability import StabilityDetector
from backend.app.hardware.mock_provider import MockScaleProvider
from backend.app.hardware.manager import ScaleManager


class TestScaleMessageParser:
    def setup_method(self):
        self.parser = ScaleMessageParser(device_id=1, default_unit=ReadingUnit.GRAM)

    def test_phoenix_standard_kg_stable(self):
        raw = "ST,GS,+000.250kg\r\n"
        reading = self.parser.parse(raw)
        assert reading is not None
        assert reading.device_id == 1
        assert reading.gross_weight_g == 250.0
        assert reading.net_weight_g == 250.0
        assert reading.stable is True
        assert reading.status == ScaleStatus.CONNECTED
        assert reading.unit == "g"

    def test_phoenix_standard_kg_unstable(self):
        raw = "US,GS,+001.500kg\r\n"
        reading = self.parser.parse(raw)
        assert reading is not None
        assert reading.gross_weight_g == 1500.0
        assert reading.stable is False
        assert reading.status == ScaleStatus.CONNECTED

    def test_phoenix_standard_g_with_tare(self):
        raw = "ST,GS,+000550.0g\r\n"
        reading = self.parser.parse(raw, current_tare_g=50.0)
        assert reading is not None
        assert reading.gross_weight_g == 550.0
        assert reading.tare_weight_g == 50.0
        assert reading.net_weight_g == 500.0
        assert reading.stable is True

    def test_phoenix_standard_reported_net(self):
        raw = "ST,NT,+000.400kg\r\n"
        reading = self.parser.parse(raw, current_tare_g=100.0)
        assert reading is not None
        assert reading.net_weight_g == 400.0
        assert reading.gross_weight_g == 500.0

    def test_direct_indicator_format(self):
        raw = "WT: 750.5g ST\r\n"
        reading = self.parser.parse(raw)
        assert reading is not None
        assert reading.gross_weight_g == 750.5
        assert reading.stable is True

    def test_compact_toledo_format(self):
        raw = "=000.250\r\n"
        reading = self.parser.parse(raw)
        assert reading is not None
        assert reading.gross_weight_g == 250.0

    def test_overload_condition(self):
        raw1 = "OL,GS,+999.999kg\r\n"
        reading1 = self.parser.parse(raw1)
        assert reading1 is not None
        assert reading1.status == ScaleStatus.OVERLOAD
        assert reading1.stable is False

        raw2 = "OVERLOAD\r\n"
        reading2 = self.parser.parse(raw2)
        assert reading2 is not None
        assert reading2.status == ScaleStatus.OVERLOAD

    def test_underload_condition(self):
        raw = "UNDERLOAD\r\n"
        reading = self.parser.parse(raw)
        assert reading is not None
        assert reading.status == ScaleStatus.UNDERLOAD

    def test_empty_or_garbage_line(self):
        assert self.parser.parse("") is None
        assert self.parser.parse("   \r\n") is None


class TestStabilityDetector:
    def test_stability_detection_steady(self):
        detector = StabilityDetector(tolerance_g=0.5, duration_ms=400, min_samples=3)
        assert not detector.add_reading(100.0)
        assert not detector.add_reading(105.0)

        detector.reset()
        t0 = time.time()
        for i in range(5):
            fake_ts = t0 + (i * 0.1)
            detector._history.append((fake_ts, 250.0 + (i * 0.02)))

        detector._prune(t0 + 0.45)
        assert detector.is_stable() is True
        metrics = detector.get_metrics()
        assert metrics["is_stable"] is True
        assert metrics["spread_g"] <= 0.5

    def test_stability_detection_unsteady(self):
        detector = StabilityDetector(tolerance_g=0.5, duration_ms=500, min_samples=3)
        t0 = time.time()
        for i in range(5):
            fake_ts = t0 + (i * 0.1)
            val = 250.0 + (3.0 if i % 2 == 0 else -2.0)
            detector._history.append((fake_ts, val))

        detector._prune(t0 + 0.45)
        assert detector.is_stable() is False


class TestMockScaleProvider:
    def test_mock_weight_and_tare(self):
        mock = MockScaleProvider(device_id=1, initial_gross_weight_g=500.0)
        mock.connect()
        assert mock.is_connected() is True

        reading = mock.get_latest_reading()
        assert reading.gross_weight_g == 500.0
        assert reading.net_weight_g == 500.0
        assert reading.tare_weight_g == 0.0
        assert reading.stable is True

        # Capture container tare of 50g
        mock.tare(50.0)
        reading = mock.get_latest_reading()
        assert reading.gross_weight_g == 500.0
        assert reading.tare_weight_g == 50.0
        assert reading.net_weight_g == 450.0
        mock.disconnect()

    def test_mock_zero(self):
        mock = MockScaleProvider(device_id=1, initial_gross_weight_g=150.0)
        mock.connect()
        mock.zero()
        reading = mock.get_latest_reading()
        assert reading.gross_weight_g == 0.0
        assert reading.net_weight_g == 0.0
        assert reading.tare_weight_g == 0.0
        mock.disconnect()

    def test_mock_disconnection_simulation(self):
        mock = MockScaleProvider(device_id=1, initial_gross_weight_g=250.0)
        mock.connect()
        mock.simulate_disconnect()
        assert mock.is_connected() is False

        reading = mock.get_latest_reading()
        assert reading.status == ScaleStatus.DISCONNECTED
        assert reading.is_stale is True
        assert reading.stable is False

        mock.simulate_reconnect()
        assert mock.is_connected() is True
        reading = mock.get_latest_reading()
        assert reading.status == ScaleStatus.CONNECTED
        mock.disconnect()

    def test_mock_overload_simulation(self):
        mock = MockScaleProvider(device_id=1)
        mock.connect()
        mock.simulate_overload()
        reading = mock.get_latest_reading()
        assert reading.status == ScaleStatus.OVERLOAD
        assert reading.stable is False
        mock.disconnect()

    def test_mock_noise_and_stability(self):
        mock = MockScaleProvider(device_id=1, initial_gross_weight_g=100.0)
        mock.connect()
        mock.set_noise(2.0)  # noise higher than 0.5g tolerance
        time.sleep(0.15)
        # Verify provider runs safely with noise
        reading = mock.get_latest_reading()
        assert reading.gross_weight_g >= 0.0
        mock.disconnect()


class TestScaleManager:
    def test_manager_lifecycle_and_subscription(self):
        mgr = ScaleManager(use_mock=True)
        mgr.start()

        reading = mgr.get_latest_reading()
        assert reading.device_id == 1
        assert reading.status == ScaleStatus.CONNECTED

        received = []
        def on_reading(r: NormalizedReading):
            received.append(r)

        mgr.add_listener(on_reading)
        time.sleep(0.25)
        assert len(received) > 0
        assert received[0].device_id == 1

        tare_weight = mgr.capture_tare(1, tare_g=25.0)
        assert tare_weight == 25.0

        mgr.remove_listener(on_reading)
        mgr.stop()

    def test_remote_reading_push_and_tare(self):
        mgr = ScaleManager(use_mock=True)
        mgr.start()

        assert mgr.is_remote_active(1) is False

        remote = NormalizedReading(
            device_id=1,
            weight_g=342.5,
            gross_weight_g=342.5,
            tare_weight_g=0.0,
            net_weight_g=342.5,
            unit="g",
            stable=True,
            status=ScaleStatus.CONNECTED,
            raw_message="ST,GS,+000342.5g",
        )
        mgr.push_remote_reading(1, remote)

        assert mgr.is_remote_active(1) is True
        latest = mgr.get_latest_reading(1)
        assert latest.gross_weight_g == 342.5
        assert latest.stable is True

        captured_tare = mgr.capture_tare(1)
        assert captured_tare == 342.5
        latest_after_tare = mgr.get_latest_reading(1)
        assert latest_after_tare.tare_weight_g == 342.5
        assert latest_after_tare.net_weight_g == 0.0

        mgr.clear_remote_reading(1)
        assert mgr.is_remote_active(1) is False
        mgr.stop()

    def test_list_available_ports_sorting(self, monkeypatch):
        from types import SimpleNamespace
        from backend.app.hardware import serial_provider

        fake_ports = [
            SimpleNamespace(device="COM1", description="Communications Port (COM1)", hwid="ACPI\\PNP0501"),
            SimpleNamespace(device="COM7", description="USB-SERIAL CH340 (COM7)", hwid="USB VID:PID=1A86:7523"),
        ]
        monkeypatch.setattr(serial_provider.serial.tools.list_ports, "comports", lambda: fake_ports)

        result = serial_provider.list_available_ports()
        assert len(result) == 2
        assert result[0]["device"] == "COM7"
        assert result[0]["is_usb_serial"] is True
        assert result[1]["device"] == "COM1"
        assert result[1]["is_usb_serial"] is False
