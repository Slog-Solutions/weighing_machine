"""
Serial Stream Parsers for Weighing Scales
Supports Phoenix SMART 8/20 ASCII protocols, Toledo continuous, CAS, and standard PRINT formats.
All parsed weights are normalized to grams (g).
"""
import re
from datetime import datetime, timezone
from typing import Optional, Tuple
import uuid

from backend.app.hardware.base import NormalizedReading, ReadingUnit, ScaleStatus


class ScaleMessageParser:
    """
    Parses incoming raw ASCII messages from digital weighing scales.
    Normalizes weight readings, polarity, units, overload/underload conditions,
    and hardware stability flags into standard NormalizedReading objects.
    """

    # Format 1: Phoenix / Toledo standard continuous: ST,GS,+000.250kg or US,NT,-001.200g
    # Groups: (stability: ST|US|OL|UL), (type: GS|NT|GW|NW), (sign: +/-), (weight: float), (unit: kg|g|lb|oz)
    REGEX_PHOENIX_STANDARD = re.compile(
        r"(?P<status>ST|US|OL|UL),\s*(?P<type>GS|NT|GW|NW),\s*(?P<sign>[+\-])?\s*(?P<weight>\d+(?:\.\d+)?)\s*(?P<unit>kg|g|lb|oz)?",
        re.IGNORECASE,
    )

    # Format 2: Direct indicator weight: WT: 250.0g ST or WN: +0.250kg US
    REGEX_WT_DIRECT = re.compile(
        r"W[TN]:\s*(?P<sign>[+\-])?\s*(?P<weight>\d+(?:\.\d+)?)\s*(?P<unit>kg|g|lb|oz)?\s*(?P<status>ST|US)?",
        re.IGNORECASE,
    )

    # Format 3: Toledo compact continuous: =000.250 or =+000.250
    REGEX_TOLEDO_COMPACT = re.compile(
        r"=\s*(?P<sign>[+\-])?\s*(?P<weight>\d+(?:\.\d+)?)",
        re.IGNORECASE,
    )

    # Format 4: Generic space-padded readout: [sign] 250.00 [g/kg] [ST/US]
    REGEX_GENERIC_PADDED = re.compile(
        r"(?P<sign>[+\-])?\s*(?P<weight>\d+(?:\.\d+)?)\s*(?P<unit>kg|g|lb|oz)?\s*(?P<status>ST|US)?",
        re.IGNORECASE,
    )

    # Overload / underload indicator patterns
    REGEX_OVERLOAD = re.compile(r"(OVERLOAD|OL|\+[-─_]{4,})", re.IGNORECASE)
    REGEX_UNDERLOAD = re.compile(r"(UNDERLOAD|UL|\-[-─_]{4,})", re.IGNORECASE)

    def __init__(self, device_id: int = 1, default_unit: ReadingUnit = ReadingUnit.GRAM):
        self.device_id = device_id
        self.default_unit = default_unit

    def parse(self, raw_line: str, current_tare_g: float = 0.0) -> Optional[NormalizedReading]:
        """
        Parse raw line from the serial port into a NormalizedReading.
        Returns None if the line does not contain a recognizable weight packet.
        """
        # Replace null bytes (emitted by some Phoenix RS232 converters) with spaces
        cleaned = raw_line.replace("\x00", " ").strip()
        if not cleaned:
            return None

        # Check for overload condition
        if self.REGEX_OVERLOAD.search(cleaned):
            return NormalizedReading(
                device_id=self.device_id,
                weight_g=999999.0,
                gross_weight_g=999999.0,
                tare_weight_g=current_tare_g,
                net_weight_g=999999.0,
                unit="g",
                stable=False,
                status=ScaleStatus.OVERLOAD,
                received_at=datetime.now(timezone.utc),
                reading_id=str(uuid.uuid4()),
                raw_message=raw_line,
            )

        # Check for underload condition
        if self.REGEX_UNDERLOAD.search(cleaned):
            return NormalizedReading(
                device_id=self.device_id,
                weight_g=-999999.0,
                gross_weight_g=-999999.0,
                tare_weight_g=current_tare_g,
                net_weight_g=-999999.0,
                unit="g",
                stable=False,
                status=ScaleStatus.UNDERLOAD,
                received_at=datetime.now(timezone.utc),
                reading_id=str(uuid.uuid4()),
                raw_message=raw_line,
            )

        # 1. Try Phoenix standard continuous format
        match = self.REGEX_PHOENIX_STANDARD.search(cleaned)
        if match:
            return self._build_from_match(match, cleaned, current_tare_g, is_phoenix_standard=True)

        # 2. Try WT direct indicator format
        match = self.REGEX_WT_DIRECT.search(cleaned)
        if match:
            return self._build_from_match(match, cleaned, current_tare_g)

        # 3. Try Toledo compact format (=000.250)
        match = self.REGEX_TOLEDO_COMPACT.search(cleaned)
        if match:
            # Compact usually defaults to kg or scale native unit
            return self._build_from_match(match, cleaned, current_tare_g, assume_kg_if_no_unit=True)

        # 4. Try generic padded format
        match = self.REGEX_GENERIC_PADDED.search(cleaned)
        if match and match.group("weight"):
            return self._build_from_match(match, cleaned, current_tare_g)

        return None

    def _build_from_match(
        self,
        match: re.Match,
        raw_message: str,
        current_tare_g: float,
        is_phoenix_standard: bool = False,
        assume_kg_if_no_unit: bool = False,
    ) -> NormalizedReading:
        groups = match.groupdict()

        # Weight value and sign
        raw_val = float(groups.get("weight", 0.0))
        sign = groups.get("sign")
        if sign == "-":
            raw_val = -raw_val

        # Unit conversion to grams
        unit_str = (groups.get("unit") or "").lower()
        if not unit_str and assume_kg_if_no_unit:
            unit_str = "kg"
        elif not unit_str:
            unit_str = self.default_unit.value

        weight_g = self._convert_to_grams(raw_val, unit_str)

        # Stability flag
        status_flag = (groups.get("status") or "").upper()
        if status_flag == "ST":
            stable = True
            status = ScaleStatus.CONNECTED
        elif status_flag in ("US", "OL", "UL"):
            stable = False
            status = ScaleStatus.OVERLOAD if status_flag == "OL" else (ScaleStatus.UNDERLOAD if status_flag == "UL" else ScaleStatus.CONNECTED)
        else:
            # If no hardware flag present, default to False; Software StabilityDetector will determine it
            stable = False
            status = ScaleStatus.CONNECTED

        # Check whether scale sent gross or net
        weight_type = (groups.get("type") or "GS").upper()
        if weight_type in ("NT", "NW"):
            # Hardware reported net weight
            net_weight_g = weight_g
            gross_weight_g = weight_g + current_tare_g
        else:
            # Hardware reported gross weight
            gross_weight_g = weight_g
            net_weight_g = max(0.0, gross_weight_g - current_tare_g)

        return NormalizedReading(
            device_id=self.device_id,
            weight_g=round(weight_g, 3),
            gross_weight_g=round(gross_weight_g, 3),
            tare_weight_g=round(current_tare_g, 3),
            net_weight_g=round(net_weight_g, 3),
            unit="g",
            stable=stable,
            status=status,
            received_at=datetime.now(timezone.utc),
            reading_id=str(uuid.uuid4()),
            raw_message=raw_message,
        )

    @staticmethod
    def _convert_to_grams(value: float, unit: str) -> float:
        unit = unit.lower().strip()
        if unit == "kg":
            return value * 1000.0
        elif unit == "lb":
            return value * 453.59237
        elif unit == "oz":
            return value * 28.349523
        else:
            return value
