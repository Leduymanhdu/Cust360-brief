import csv
import re
from pathlib import Path


CROSSWALK_PATH = (
    Path(__file__).resolve().parents[1] / "data" / "identity" / "crosswalk.csv"
)
EXPECTED_COLUMNS = [
    "source_id",
    "account_id",
    "legal_name",
    "trading_name",
    "source_system",
    "mapped_by",
    "approved_by",
    "approval_date",
    "status",
    "note",
]


def load_crosswalk():
    with CROSSWALK_PATH.open(encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream)
        return reader.fieldnames, list(reader)


def test_acc_01_and_acc_03_remain_separate():
    _, rows = load_crosswalk()
    by_account_id = {row["account_id"]: row for row in rows}

    acc_01 = by_account_id["ACC 01"]
    acc_03 = by_account_id["ACC 03"]

    assert acc_01["legal_name"] == acc_03["legal_name"]
    assert acc_01["account_id"] != acc_03["account_id"]


def test_source_and_account_ids_are_nonempty_and_unique():
    _, rows = load_crosswalk()
    source_ids = [row["source_id"].strip() for row in rows]
    account_ids = [row["account_id"].strip() for row in rows]

    assert all(source_ids)
    assert all(account_ids)
    assert len(source_ids) == len(set(source_ids))
    assert len(account_ids) == len(set(account_ids))


def test_approval_fields_match_status():
    _, rows = load_crosswalk()

    for row in rows:
        if row["status"] == "approved":
            assert row["approved_by"].strip()
            assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", row["approval_date"])
        elif row["status"] == "pending":
            assert row["approved_by"] == ""
            assert row["approval_date"] == ""


def test_crosswalk_has_utf8_encoding_and_expected_schema():
    columns, rows = load_crosswalk()

    assert columns == EXPECTED_COLUMNS
    assert rows
    assert all(row["mapped_by"] == "Nguyễn Thành Nhân" for row in rows)
