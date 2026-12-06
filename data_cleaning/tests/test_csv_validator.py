import csv
import json

from data_cleaning.validators.csv_validator import main, validate_csv_files


def _write_csv(path, headers, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(headers)
        writer.writerows(rows)


def _setup_files(tmp_path, rows, headers=None, crosswalk_rows=None):
    headers = headers or [
        "account_id",
        "doc_number",
        "issue_date",
        "due_date",
        "subtotal",
        "tax_amount",
        "total_amount",
    ]
    crosswalk = tmp_path / "crosswalk.csv"
    _write_csv(
        crosswalk,
        ["source_id", "account_id", "status"],
        crosswalk_rows or [["SRC-1", "ACC-1", "approved"]],
    )
    document = tmp_path / "documents.csv"
    _write_csv(document, headers, rows)
    return validate_csv_files(
        input_dir=tmp_path,
        crosswalk_path=crosswalk,
        files=["documents.csv"],
    )


def test_reports_unmapped_account_and_source_ids(tmp_path):
    headers = ["account_id", "source_id", "doc_number"]
    errors = _setup_files(
        tmp_path,
        [["ORPHAN-ACCOUNT", "ORPHAN-SOURCE", "INV-1"]],
        headers=headers,
    )

    references = {
        (error["column"], error["invalid_value"])
        for error in errors
        if error["rule"] == "crosswalk_reference"
    }
    assert references == {
        ("account_id", "ORPHAN-ACCOUNT"),
        ("source_id", "ORPHAN-SOURCE"),
    }
    assert all(
        {"file_name", "row_number", "column", "rule", "invalid_value", "message"} <= error.keys()
        for error in errors
    )


def test_reports_invalid_date_format_and_due_date_before_issue_date(tmp_path):
    errors = _setup_files(
        tmp_path,
        [
            ["ACC-1", "INV-1", "31/12/2026", "2027-01-01", "10", "1", "11"],
            ["ACC-1", "INV-2", "2026-12-31", "2026-12-30", "10", "1", "11"],
        ],
    )

    assert any(error["rule"] == "date_format" and error["invalid_value"] == "31/12/2026" for error in errors)
    assert any(error["rule"] == "date_order" for error in errors)


def test_reports_negative_and_inconsistent_financial_values(tmp_path):
    errors = _setup_files(
        tmp_path,
        [
            ["ACC-1", "INV-1", "2026-12-31", "2027-01-01", "-10", "1", "-9"],
            ["ACC-1", "INV-2", "2026-12-31", "2027-01-01", "10", "1", "12"],
        ],
    )

    assert any(error["rule"] == "nonnegative" and error["column"] == "subtotal" for error in errors)
    assert any(error["rule"] == "financial_total" for error in errors)


def test_reports_missing_required_field_and_duplicate_document_number(tmp_path):
    errors = _setup_files(
        tmp_path,
        [
            ["", "INV-1", "2026-12-31", "2027-01-01", "10", "1", "11"],
            ["ACC-1", "INV-2", "2026-12-31", "2027-01-01", "10", "1", "11"],
            ["ACC-1", "INV-2", "2026-12-31", "2027-01-01", "10", "1", "11"],
        ],
    )

    assert any(error["rule"] == "required" and error["column"] == "account_id" for error in errors)
    assert any(error["rule"] == "duplicate_key" and error["column"] == "doc_number" for error in errors)


def test_valid_data_passes(tmp_path):
    errors = _setup_files(
        tmp_path,
        [["ACC-1", "INV-1", "2026-12-31", "2027-01-01", "10", "1", "11"]],
    )

    assert errors == []


def test_reports_dirty_headers_and_blank_rows(tmp_path):
    errors = _setup_files(
        tmp_path,
        [["ACC-1", "INV-1", "2026-12-31", "2027-01-01", "10", "1", "11"], ["", "", "", "", "", "", ""]],
        headers=[
            " account_id",
            "doc_number",
            "issue_date",
            "due_date",
            "subtotal",
            "tax_amount",
            "total_amount",
        ],
    )

    assert any(error["rule"] == "column_name" for error in errors)
    assert any(error["rule"] == "blank_row" for error in errors)


def test_cli_prints_json_and_exports_csv(tmp_path, capsys):
    _setup_files(
        tmp_path,
        [["ACC-1", "INV-1", "2026-12-31", "2027-01-01", "10", "1", "11"]],
    )
    arguments = [
        "--input-dir",
        str(tmp_path),
        "--crosswalk",
        str(tmp_path / "crosswalk.csv"),
        "--files",
        "documents.csv",
    ]

    assert main(arguments) == 0
    printed_report = json.loads(capsys.readouterr().out)
    assert printed_report["error_count"] == 0

    csv_report = tmp_path / "report.csv"
    assert main(arguments + ["--format", "csv", "--output", str(csv_report)]) == 0
    assert csv_report.read_text(encoding="utf-8").splitlines()[0] == (
        "file_name,row_number,column,rule,invalid_value,message"
    )
