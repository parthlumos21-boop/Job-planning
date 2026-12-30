"""Shared 3-decimal rounding and formula helpers for Warehouse 1 & Warehouse 2."""
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

ZERO = Decimal("0.000")
THREE_DP = Decimal("0.001")
AUDIT_TOLERANCE = Decimal("0.001")


def round_qty(val: Any) -> Decimal:
    """Round any numeric quantity to 3 decimal places using ROUND_HALF_UP."""
    if val is None or val == "":
        return ZERO
    try:
        d = val if isinstance(val, Decimal) else Decimal(str(val))
    except Exception:
        return ZERO
    return d.quantize(THREE_DP, rounding=ROUND_HALF_UP)


def to_float(val: Any) -> float:
    """Return a float rounded to 3 decimal places for JSON serialization."""
    return float(round_qty(val))


def calc_w1_available(w1_total: Any, in_transit: Any) -> Decimal:
    """W1 Available = max(0, W1 Total - In Transit)."""
    return max(ZERO, round_qty(round_qty(w1_total) - round_qty(in_transit)))


def calc_w2_available(w2_received: Any, w2_reserved: Any) -> Decimal:
    """W2 Available = max(0, W2 Received - W2 Reserved)."""
    return max(ZERO, round_qty(round_qty(w2_received) - round_qty(w2_reserved)))


def calc_w2_unused(w2_reserved: Any, w2_used: Any) -> Decimal:
    """W2 Unused = max(0, W2 Reserved - W2 Used)."""
    return max(ZERO, round_qty(round_qty(w2_reserved) - round_qty(w2_used)))


def calc_job_unused(reserved: Any, used: Any, returned: Any) -> Decimal:
    """Job Unused = max(0, Reserved - Used - Returned)."""
    return max(ZERO, round_qty(round_qty(reserved) - round_qty(used) - round_qty(returned)))


def calc_job_returnable(job_unused: Any, pending_return: Any) -> Decimal:
    """Job Returnable = max(0, Job Unused - Pending Return)."""
    return max(ZERO, round_qty(round_qty(job_unused) - round_qty(pending_return)))


def calc_net_transferred(gross_transferred: Any, returned_to_w1: Any) -> Decimal:
    """Net Transferred = max(0, Gross Transferred - Returned to W1)."""
    return max(ZERO, round_qty(round_qty(gross_transferred) - round_qty(returned_to_w1)))


def is_balanced(stored: Any, expected: Any) -> tuple[Decimal, str]:
    """Return (difference, status) without modifying stored quantities."""
    diff = round_qty(round_qty(stored) - round_qty(expected))
    status = "Balanced" if abs(diff) <= AUDIT_TOLERANCE else "Check Difference"
    return diff, status


def normalize_material_name(name: Any) -> str:
    """Collapse internal whitespace and lowercase for duplicate prevention."""
    return " ".join(str(name or "").strip().split()).lower()
