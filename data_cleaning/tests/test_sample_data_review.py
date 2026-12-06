import json
import re
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[2]
REPORTS_DIR = PROJECT_ROOT / "data_cleaning" / "reports"
DETAILS_PATH = REPORTS_DIR / "sample_validation_details.json"
SUMMARY_PATH = REPORTS_DIR / "sample_validation_report.md"
INPUT_DIR = PROJECT_ROOT / "data_cleaning" / "data" / "input_csv"


def _read_markdown_csv_summary(markdown):
    rows = {}
    for line in markdown.splitlines():
        if not line.startswith("|"):
            continue
        columns = [column.strip() for column in line.strip("|").split("|")]
        if len(columns) != 6 or columns[0] in {"Tên tệp", "Tổng cộng", "---"}:
            continue
        if columns[1].isdigit():
            rows[columns[0]] = {
                "record_count": int(columns[1]),
                "valid_record_count": int(columns[2]),
                "invalid_record_count": int(columns[3]),
                "status": columns[4],
            }
    return rows


def test_sample_validation_reports_exist_and_are_nonempty_utf8():
    assert DETAILS_PATH.is_file()
    assert SUMMARY_PATH.is_file()

    details_text = DETAILS_PATH.read_text(encoding="utf-8")
    summary_text = SUMMARY_PATH.read_text(encoding="utf-8")

    assert details_text.strip()
    assert summary_text.strip()
    json.loads(details_text)


def test_reports_cover_all_eleven_csv_documents_and_match_statistics():
    details = json.loads(DETAILS_PATH.read_text(encoding="utf-8"))
    summary_text = SUMMARY_PATH.read_text(encoding="utf-8")
    csv_report = details["csv_validation"]
    actual_files = sorted(
        path.name
        for path in INPUT_DIR.glob("*.csv")
        if path.name.casefold() != "crosswalk.csv"
    )
    file_reports = csv_report["files"]

    assert len(actual_files) == 11
    assert csv_report["files_expected"] == 11
    assert csv_report["files_scanned"] == 11
    assert sorted(report["file_name"] for report in file_reports) == actual_files
    assert csv_report["records_checked"] == sum(
        report["record_count"] for report in file_reports
    )
    assert csv_report["records_valid"] == sum(
        report["valid_record_count"] for report in file_reports
    )
    assert csv_report["records_invalid"] == sum(
        report["invalid_record_count"] for report in file_reports
    )
    assert csv_report["error_count"] == len(csv_report["errors"])
    expected_error_fields = {
        "file_name",
        "row_number",
        "column",
        "rule",
        "invalid_value",
        "message",
    }
    assert all(
        expected_error_fields <= error.keys() for error in csv_report["errors"]
    )

    markdown_rows = _read_markdown_csv_summary(summary_text)
    assert set(markdown_rows) == set(actual_files)
    for report in file_reports:
        markdown_row = markdown_rows[report["file_name"]]
        assert markdown_row == {
            "record_count": report["record_count"],
            "valid_record_count": report["valid_record_count"],
            "invalid_record_count": report["invalid_record_count"],
            "status": report["status"],
        }

    total_row = re.search(
        r"(?m)^\| Tổng cộng \| (\d+) \| (\d+) \| (\d+) \|",
        summary_text,
    )
    assert total_row is not None
    assert tuple(map(int, total_row.groups())) == (
        csv_report["records_checked"],
        csv_report["records_valid"],
        csv_report["records_invalid"],
    )
