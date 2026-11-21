"""
Automatic Counting Engine Service
Centralized calculation service for weight-based quantity estimation.
All internal weight calculations are strictly in grams.
Uses Decimal arithmetic for financial & stock integrity.
"""
from decimal import Decimal, ROUND_HALF_UP
from typing import Optional, Tuple


class CountingEngine:
    """
    Implements weight-to-piece-count estimation with resolution and quality validation.
    """

    @staticmethod
    def calculate_apw(reference_net_weight_g: float, reference_quantity: int) -> float:
        """
        Calculate Average Piece Weight:
        APW = Reference Net Weight / Reference Quantity
        """
        if reference_quantity <= 0:
            raise ValueError("Reference sample quantity must be strictly greater than 0.")
        if reference_net_weight_g <= 0.0:
            raise ValueError("Reference net sample weight must be strictly greater than 0.")

        dec_weight = Decimal(str(reference_net_weight_g))
        dec_qty = Decimal(str(reference_quantity))
        apw = (dec_weight / dec_qty).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
        return float(apw)

    @staticmethod
    def calculate_quantity(
        gross_weight_g: float,
        tare_weight_g: float,
        apw_g: float,
        scale_division_g: float = 1.0,
    ) -> Tuple[float, int, Optional[str]]:
        """
        Calculate piece count from gross weight, tare, and APW.
        Returns: (raw_unrounded_qty, rounded_pieces, optional_quality_warning)
        """
        if apw_g <= 0:
            raise ValueError("APW must be greater than 0 to perform weight-based counting.")

        if gross_weight_g < 0:
            raise ValueError("Gross weight cannot be negative.")

        if tare_weight_g < 0:
            raise ValueError("Tare weight cannot be negative.")

        dec_gross = Decimal(str(gross_weight_g))
        dec_tare = Decimal(str(tare_weight_g))
        dec_net = dec_gross - dec_tare

        if dec_net < Decimal("0"):
            raise ValueError("Net weight cannot be negative (gross is less than tare).")

        dec_apw = Decimal(str(apw_g))
        raw_qty = dec_net / dec_apw
        rounded_qty = int(raw_qty.quantize(Decimal("1"), rounding=ROUND_HALF_UP))

        # Check resolution ratio
        quality_warning = None
        if scale_division_g > 0:
            resolution_ratio = scale_division_g / apw_g
            if resolution_ratio > 0.20:
                pct = round(resolution_ratio * 100, 1)
                quality_warning = (
                    f"Scale division ({scale_division_g}g) is {pct}% of piece APW ({apw_g}g). "
                    "Counting error of +/- 1 piece or more may occur."
                )

        return float(raw_qty), rounded_qty, quality_warning

    @staticmethod
    def check_calibration_quality(apw_g: float, scale_division_g: float) -> Tuple[float, Optional[str], bool]:
        """
        Evaluates whether a scale is suitable for counting a product with the given APW.
        Returns: (resolution_ratio_pct, warning_message, is_suitable)
        """
        if apw_g <= 0:
            return 0.0, "Invalid APW", False

        ratio = (scale_division_g / apw_g) * 100.0
        ratio_rounded = round(ratio, 2)

        if ratio > 100.0:
            msg = f"Scale division ({scale_division_g}g) exceeds item weight ({apw_g}g). Scale cannot reliably count individual pieces."
            return ratio_rounded, msg, False
        elif ratio > 25.0:
            msg = f"Scale division is {ratio_rounded}% of item weight. Significant counting variance expected."
            return ratio_rounded, msg, True
        else:
            return ratio_rounded, None, True
