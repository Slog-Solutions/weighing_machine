"""
Unit Tests for Automatic Counting Engine Service
"""
import pytest
from backend.app.services.counting_service import CountingEngine


class TestCountingEngine:
    def test_calculate_apw_standard(self):
        # 100 pieces weighing 100 grams = 1.0000 g/pc
        apw = CountingEngine.calculate_apw(reference_net_weight_g=100.0, reference_quantity=100)
        assert apw == 1.0

    def test_calculate_apw_fractional(self):
        # 50 pieces weighing 12.5 grams = 0.25 g/pc
        apw = CountingEngine.calculate_apw(reference_net_weight_g=12.5, reference_quantity=50)
        assert apw == 0.25

    def test_calculate_apw_invalid_inputs(self):
        with pytest.raises(ValueError, match="strictly greater than 0"):
            CountingEngine.calculate_apw(reference_net_weight_g=0.0, reference_quantity=100)

        with pytest.raises(ValueError, match="strictly greater than 0"):
            CountingEngine.calculate_apw(reference_net_weight_g=50.0, reference_quantity=0)

    def test_calculate_quantity_example_scenario(self):
        # Gross: 550g, Tare: 50g, Net: 500g, APW: 1.0g -> 500 pieces
        raw_qty, rounded_qty, warn = CountingEngine.calculate_quantity(
            gross_weight_g=550.0,
            tare_weight_g=50.0,
            apw_g=1.0,
            scale_division_g=0.1,
        )
        assert rounded_qty == 500
        assert raw_qty == 500.0
        assert warn is None

    def test_calculate_quantity_rounding_half_up(self):
        # Net: 25.5g, APW: 1.0g -> 26 pieces
        raw_qty, rounded_qty, _ = CountingEngine.calculate_quantity(
            gross_weight_g=25.5,
            tare_weight_g=0.0,
            apw_g=1.0,
            scale_division_g=0.1,
        )
        assert rounded_qty == 26

    def test_calculate_quantity_negative_net_rejection(self):
        with pytest.raises(ValueError, match="Net weight cannot be negative"):
            CountingEngine.calculate_quantity(
                gross_weight_g=40.0,
                tare_weight_g=50.0,  # tare > gross
                apw_g=1.0,
            )

    def test_calculate_quantity_invalid_apw(self):
        with pytest.raises(ValueError, match="APW must be greater than 0"):
            CountingEngine.calculate_quantity(
                gross_weight_g=100.0,
                tare_weight_g=0.0,
                apw_g=0.0,
            )

    def test_resolution_quality_warning(self):
        # APW = 1.0g, Scale division = 0.5g -> 50% ratio (> 20% threshold)
        _, _, warn = CountingEngine.calculate_quantity(
            gross_weight_g=200.0,
            tare_weight_g=0.0,
            apw_g=1.0,
            scale_division_g=0.5,
        )
        assert warn is not None
        assert "50.0%" in warn

    def test_calibration_suitability(self):
        # Scale division = 1.0g, Item = 0.5g -> 200% ratio -> Not suitable
        ratio, msg, is_suitable = CountingEngine.check_calibration_quality(apw_g=0.5, scale_division_g=1.0)
        assert is_suitable is False
        assert "exceeds item weight" in msg

        # Scale division = 0.1g, Item = 2.0g -> 5% ratio -> Suitable
        ratio, msg, is_suitable = CountingEngine.check_calibration_quality(apw_g=2.0, scale_division_g=0.1)
        assert is_suitable is True
        assert msg is None
