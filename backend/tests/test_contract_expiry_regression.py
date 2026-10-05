"""Regression notes for contract expiry handling.

The production behavior is integration-tested through the API. These assertions
document the date-overlap rule that prevents expired historical contracts from
blocking the next term while still rejecting overlapping terms.
"""
from datetime import date


def overlaps(a_start, a_end, b_start, b_end):
    return a_start <= b_end and a_end >= b_start


def test_expired_previous_term_does_not_overlap_new_term():
    assert not overlaps(
        date(2026, 8, 22), date(2026, 9, 21),
        date(2026, 9, 22), date(2026, 10, 21),
    )


def test_same_day_overlap_is_rejected():
    assert overlaps(
        date(2026, 8, 22), date(2026, 9, 21),
        date(2026, 9, 21), date(2026, 10, 20),
    )
