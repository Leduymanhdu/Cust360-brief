import re
import sqlite3
from pathlib import Path

import pytest


CONSTRAINTS_PATH = (
    Path(__file__).resolve().parents[1] / "database" / "constraints.sql"
)


def _strip_sql_comments(sql):
    return re.sub(r"--[^\n]*", "", sql)


def test_constraints_file_exists_and_is_valid_utf8():
    assert CONSTRAINTS_PATH.is_file()
    sql = CONSTRAINTS_PATH.read_text(encoding="utf-8")

    assert sql.strip()
    assert not sql.startswith("\ufeff")


def test_constraints_sql_has_balanced_parentheses_and_terminated_statements():
    sql = _strip_sql_comments(CONSTRAINTS_PATH.read_text(encoding="utf-8"))
    depth = 0
    in_string = False
    index = 0

    while index < len(sql):
        character = sql[index]

        if character == "'":
            if in_string and index + 1 < len(sql) and sql[index + 1] == "'":
                index += 2
                continue
            in_string = not in_string
        elif not in_string and character == "(":
            depth += 1
        elif not in_string and character == ")":
            depth -= 1
            assert depth >= 0, "SQL có dấu ngoặc đóng không khớp."
        index += 1

    assert not in_string, "SQL có chuỗi chưa đóng."
    assert depth == 0, "SQL có dấu ngoặc chưa đóng."
    assert sql.rstrip().endswith(";")

    # Mọi lệnh ALTER TABLE trong tệp phải kết thúc bằng dấu chấm phẩy.
    alter_statements = re.findall(
        r"\bALTER\s+TABLE\b.*?;",
        sql,
        flags=re.IGNORECASE | re.DOTALL,
    )
    assert alter_statements
    assert all(statement.rstrip().endswith(";") for statement in alter_statements)


def test_core_jira_kan_15_constraints_are_present():
    sql = re.sub(
        r"\s+",
        " ",
        _strip_sql_comments(CONSTRAINTS_PATH.read_text(encoding="utf-8")),
    ).upper()

    assert re.search(
        r"ALTER TABLE USERS ADD CONSTRAINT \w+ CHECK "
        r"\(ROLE IN \('ADMIN', 'SALES', 'SERVICE'\)\)",
        sql,
    )
    assert re.search(
        r"ALTER TABLE CROSSWALK ADD CONSTRAINT \w+ UNIQUE "
        r"\(SOURCE_SYSTEM, SOURCE_ACCOUNT_ID\)",
        sql,
    )
    assert re.search(
        r"ALTER TABLE COMMERCIAL_RECORDS ADD CONSTRAINT \w+ CHECK "
        r"\(RECORD_TYPE IN \('QUOTATION', 'ORDER'\)\)",
        sql,
    )


def test_sqlite_simulation_accepts_valid_rows_and_rejects_core_violations():
    connection = sqlite3.connect(":memory:")
    connection.executescript(
        """
        CREATE TABLE users (
            role TEXT NOT NULL CHECK (role IN ('ADMIN', 'SALES', 'SERVICE'))
        );
        CREATE TABLE crosswalk (
            source_system TEXT NOT NULL,
            source_account_id TEXT NOT NULL,
            UNIQUE (source_system, source_account_id)
        );
        CREATE TABLE commercial_records (
            record_type TEXT NOT NULL
                CHECK (record_type IN ('QUOTATION', 'ORDER'))
        );
        """
    )

    connection.execute("INSERT INTO users (role) VALUES (?)", ("ADMIN",))
    connection.execute(
        "INSERT INTO crosswalk (source_system, source_account_id) VALUES (?, ?)",
        ("ERP", "A-100"),
    )
    connection.execute(
        "INSERT INTO commercial_records (record_type) VALUES (?)",
        ("ORDER",),
    )

    with pytest.raises(sqlite3.IntegrityError):
        connection.execute("INSERT INTO users (role) VALUES (?)", ("GUEST",))
    with pytest.raises(sqlite3.IntegrityError):
        connection.execute(
            "INSERT INTO crosswalk (source_system, source_account_id) "
            "VALUES (?, ?)",
            ("ERP", "A-100"),
        )
    with pytest.raises(sqlite3.IntegrityError):
        connection.execute(
            "INSERT INTO commercial_records (record_type) VALUES (?)",
            ("INVOICE",),
        )

    connection.close()
