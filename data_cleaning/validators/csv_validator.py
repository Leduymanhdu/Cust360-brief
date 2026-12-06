"""Validate the source CSV files used by the data-cleaning pipeline."""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Iterable, TextIO


DATA_DIR = Path(__file__).resolve().parents[1] / "data"
DEFAULT_INPUT_DIR = DATA_DIR / "input_csv"
DEFAULT_CROSSWALK_PATH = DATA_DIR / "identity" / "crosswalk.csv"
DOCUMENT_FILES = (
    "credit_notes.csv",
    "debit_notes.csv",
    "delivery_notes.csv",
    "invoices.csv",
    "meeting_minutes.csv",
    "notes.csv",
    "payment_receipts.csv",
    "purchase_orders.csv",
    "quotes.csv",
    "sales_orders.csv",
    "work_orders.csv",
)

ERROR_FIELDS = (
    "file_name",
    "row_number",
    "column",
    "rule",
    "invalid_value",
    "message",
)
DATE_PATTERN = re.compile(r"\d{4}-\d{2}-\d{2}\Z")
NUMBER_PATTERN = re.compile(r"-?(?:\d+(?:\.\d*)?|\.\d+)\Z")
NUMERIC_COLUMNS = {
    "amount",
    "balance_due",
    "credit_amount",
    "debit_amount",
    "invoice_amount",
    "line_total",
    "planned_cost",
    "quantity",
    "quote_amount",
    "receipt_amount",
    "subtotal",
    "tax_amount",
    "taxable_value",
    "total_amount",
    "total_qty",
    "unit_price",
}
REQUIRED_KEY_COLUMNS = {"account_id", "doc_number", "id", "source_id", "source_record_id"}
UNIQUE_KEY_COLUMNS = {"doc_number", "id", "source_id", "source_record_id"}
IDENTITY_COLUMNS = {"account_id", "source_id"}


def _error(
    file_name: str,
    row_number: int | None,
    column: str,
    rule: str,
    invalid_value: str,
    message: str,
) -> dict[str, object]:
    return {
        "file_name": file_name,
        "row_number": row_number,
        "column": column,
        "rule": rule,
        "invalid_value": invalid_value,
        "message": message,
    }


def _read_csv(path: Path, errors: list[dict[str, object]]) -> tuple[list[str], list[tuple[int, dict[str, str]]]]:
    try:
        with path.open(encoding="utf-8-sig", errors="strict", newline="") as stream:
            reader = csv.reader(stream, strict=True)
            try:
                raw_headers = next(reader)
            except StopIteration:
                errors.append(
                    _error(path.name, 1, "", "file_structure", "", "Tệp CSV rỗng, thiếu header.")
                )
                return [], []

            headers = [header.strip() for header in raw_headers]
            for index, (raw_header, header) in enumerate(zip(raw_headers, headers)):
                if not header:
                    errors.append(
                        _error(path.name, 1, str(index + 1), "column_name", raw_header, "Tên cột không được để trống.")
                    )
                if raw_header != header:
                    errors.append(
                        _error(path.name, 1, header, "column_name", raw_header, "Tên cột có khoảng trắng thừa.")
                    )
            if len(headers) != len(set(headers)):
                errors.append(
                    _error(path.name, 1, "", "column_name", ",".join(headers), "Tên cột bị trùng sau khi loại khoảng trắng.")
                )

            rows: list[tuple[int, dict[str, str]]] = []
            for raw_row in reader:
                row_number = reader.line_num
                if not raw_row or all(not value.strip() for value in raw_row):
                    errors.append(
                        _error(path.name, row_number, "", "blank_row", "", "Dòng trắng hoàn toàn không được phép.")
                    )
                    continue
                if len(raw_row) != len(headers):
                    errors.append(
                        _error(
                            path.name,
                            row_number,
                            "",
                            "row_structure",
                            str(len(raw_row)),
                            f"Dòng có {len(raw_row)} trường, trong khi header có {len(headers)}.",
                        )
                    )
                    continue
                rows.append((row_number, dict(zip(headers, raw_row))))
            return headers, rows
    except (UnicodeDecodeError, csv.Error, OSError) as exc:
        errors.append(
            _error(path.name, None, "", "file_read", "", f"Không đọc được CSV UTF-8 hợp lệ: {exc}")
        )
        return [], []


def _load_crosswalk(path: Path, errors: list[dict[str, object]]) -> set[str]:
    headers, rows = _read_csv(path, errors)
    if not headers:
        return set()
    if not {"source_id", "account_id"}.issubset(headers):
        errors.append(
            _error(
                path.name,
                1,
                "",
                "crosswalk_schema",
                ",".join(headers),
                "Crosswalk cần có cột source_id và account_id.",
            )
        )
        return set()

    identifiers: set[str] = set()
    has_status = "status" in headers
    for row_number, row in rows:
        status = row.get("status", "").strip().casefold()
        if has_status and status != "approved":
            continue
        identifiers.update(
            value.strip()
            for value in (row.get("source_id", ""), row.get("account_id", ""))
            if value.strip()
        )
    return identifiers


def _is_date_column(column: str) -> bool:
    return column.casefold() == "date" or column.casefold().endswith("_date")


def _is_numeric_column(column: str) -> bool:
    name = column.casefold()
    return name in NUMERIC_COLUMNS or name.endswith("_amount") or name.endswith("_cost")


def _validate_rows(
    path: Path,
    headers: list[str],
    rows: list[tuple[int, dict[str, str]]],
    crosswalk_ids: set[str],
    errors: list[dict[str, object]],
) -> None:
    key_columns = [column for column in headers if column.casefold() in REQUIRED_KEY_COLUMNS]
    normalized_headers = {column.casefold(): column for column in headers}
    seen_keys: dict[str, dict[tuple[str, ...], int]] = {
        column: {} for column in key_columns if column.casefold() in UNIQUE_KEY_COLUMNS
    }
    line_column = normalized_headers.get("line_no")

    for row_number, row in rows:
        for column in key_columns:
            value = row[column].strip()
            if not value:
                errors.append(
                    _error(path.name, row_number, column, "required", value, f"Trường khóa {column} không được để trống.")
                )
                continue
            if column.casefold() in IDENTITY_COLUMNS and value not in crosswalk_ids:
                errors.append(
                    _error(
                        path.name,
                        row_number,
                        column,
                        "crosswalk_reference",
                        value,
                        f"Mã định danh '{value}' không có mapping hợp lệ trong crosswalk.",
                    )
                )
            if column.casefold() in UNIQUE_KEY_COLUMNS:
                if column.casefold() == "doc_number" and line_column:
                    duplicate_key = (value, row[line_column].strip())
                else:
                    duplicate_key = (value,)
                first_row = seen_keys[column].get(duplicate_key)
                if first_row is not None:
                    errors.append(
                        _error(
                            path.name,
                            row_number,
                            column,
                            "duplicate_key",
                            value,
                            f"Khóa bị trùng với dòng {first_row}.",
                        )
                    )
                else:
                    seen_keys[column][duplicate_key] = row_number

        parsed_dates: dict[str, date] = {}
        for column in headers:
            value = row[column].strip()
            if not value or not _is_date_column(column):
                continue
            try:
                if not DATE_PATTERN.fullmatch(value):
                    raise ValueError("không đúng mẫu YYYY-MM-DD")
                parsed = date.fromisoformat(value)
                if parsed.year < 1900 or parsed.year > 2100:
                    raise ValueError("năm nằm ngoài khoảng hợp lý 1900–2100")
                parsed_dates[column.casefold()] = parsed
            except ValueError as exc:
                errors.append(
                    _error(
                        path.name,
                        row_number,
                        column,
                        "date_format",
                        value,
                        f"Ngày phải là ngày ISO 8601 hợp lệ (YYYY-MM-DD): {exc}.",
                    )
                )
        issue_date = parsed_dates.get("issue_date")
        due_date = parsed_dates.get("due_date")
        if issue_date and due_date and due_date < issue_date:
            errors.append(
                _error(
                    path.name,
                    row_number,
                    normalized_headers.get("due_date", "due_date"),
                    "date_order",
                    row.get(normalized_headers.get("due_date", "due_date"), ""),
                    "due_date phải lớn hơn hoặc bằng issue_date.",
                )
            )

        numbers: dict[str, Decimal] = {}
        for column in headers:
            value = row[column].strip()
            if not value or not _is_numeric_column(column):
                continue
            if not NUMBER_PATTERN.fullmatch(value):
                errors.append(
                    _error(
                        path.name,
                        row_number,
                        column,
                        "numeric_format",
                        value,
                        "Giá trị phải là số thập phân thuần, không có ký hiệu tiền tệ hoặc dấu phân cách.",
                    )
                )
                continue
            try:
                number = Decimal(value)
            except InvalidOperation:
                errors.append(
                    _error(path.name, row_number, column, "numeric_format", value, "Giá trị không phải số hợp lệ.")
                )
                continue
            numbers[column.casefold()] = number
            if number < 0:
                errors.append(
                    _error(path.name, row_number, column, "nonnegative", value, f"{column} phải lớn hơn hoặc bằng 0.")
                )

        if {"subtotal", "tax_amount", "total_amount"}.issubset(numbers):
            expected_total = numbers["subtotal"] + numbers["tax_amount"]
            if abs(expected_total - numbers["total_amount"]) > Decimal("0.01"):
                errors.append(
                    _error(
                        path.name,
                        row_number,
                        normalized_headers.get("total_amount", "total_amount"),
                        "financial_total",
                        row[normalized_headers.get("total_amount", "total_amount")],
                        "total_amount phải bằng subtotal + tax_amount với sai số tối đa 0.01.",
                    )
                )


def validate_csv_files(
    input_dir: str | Path = DEFAULT_INPUT_DIR,
    crosswalk_path: str | Path = DEFAULT_CROSSWALK_PATH,
    files: Iterable[str | Path] | None = None,
) -> list[dict[str, object]]:
    """Return structured validation errors for the selected document CSVs."""
    input_path = Path(input_dir)
    reference_path = Path(crosswalk_path)
    errors: list[dict[str, object]] = []
    crosswalk_ids = _load_crosswalk(reference_path, errors)
    selected_files = DOCUMENT_FILES if files is None else files

    for selected in selected_files:
        path = Path(selected)
        if not path.is_absolute():
            path = input_path / path
        if not path.is_file():
            errors.append(
                _error(path.name, None, "", "file_missing", str(path), "Không tìm thấy tệp CSV.")
            )
            continue
        headers, rows = _read_csv(path, errors)
        if headers:
            _validate_rows(path, headers, rows, crosswalk_ids, errors)
    return errors


def _write_report(errors: list[dict[str, object]], output_format: str, stream: TextIO) -> None:
    if output_format == "csv":
        writer = csv.DictWriter(stream, fieldnames=ERROR_FIELDS)
        writer.writeheader()
        writer.writerows(errors)
    else:
        json.dump({"error_count": len(errors), "errors": errors}, stream, ensure_ascii=False, indent=2)
        stream.write("\n")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate the data_cleaning document CSV files.")
    parser.add_argument("--input-dir", type=Path, default=DEFAULT_INPUT_DIR)
    parser.add_argument("--crosswalk", type=Path, default=DEFAULT_CROSSWALK_PATH)
    parser.add_argument("--files", nargs="*", help="CSV file names (default: all 11 document files).")
    parser.add_argument("--format", choices=("json", "csv"), default="json")
    parser.add_argument("--output", type=Path, help="Write the JSON/CSV report to this file.")
    args = parser.parse_args(argv)

    errors = validate_csv_files(args.input_dir, args.crosswalk, args.files)
    if args.output:
        with args.output.open("w", encoding="utf-8", newline="") as stream:
            _write_report(errors, args.format, stream)
    else:
        if hasattr(sys.stdout, "reconfigure"):
            sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
        _write_report(errors, args.format, sys.stdout)
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
