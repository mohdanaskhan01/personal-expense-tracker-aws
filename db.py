"""Amazon DynamoDB data access helpers for Personal Expense Tracker."""

from __future__ import annotations

import os
import re
import uuid
from datetime import datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from typing import Any, Optional

import boto3
from boto3.dynamodb.conditions import Attr
from botocore.exceptions import (
    BotoCoreError,
    ClientError,
    NoCredentialsError,
    PartialCredentialsError,
)
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

AWS_REGION: str = (
    (os.getenv("AWS_REGION") or os.getenv("AWS_DEFAULT_REGION") or "ap-southeast-2").strip()
    or "ap-southeast-2"
)
DYNAMODB_TABLE: str = (
    os.getenv("DYNAMODB_TABLE", "PersonalExpenses").strip() or "PersonalExpenses"
)

MAX_AMOUNT: Decimal = Decimal("1000000000.00")
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

ALLOWED_CATEGORIES: tuple[str, ...] = (
    "Food",
    "Travel",
    "Utilities",
    "Shopping",
    "Education",
    "Other",
)


class DynamoDBServiceError(Exception):
    """Domain-safe wrapper for DynamoDB failures mapped to HTTP responses."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _get_table():
    """Return a Boto3 DynamoDB Table resource using the default credential chain."""
    dynamodb = boto3.resource("dynamodb", region_name=AWS_REGION)
    return dynamodb.Table(DYNAMODB_TABLE)


def validate_iso_date(value: str, field_name: str = "date") -> str:
    """Ensure a string strictly matches YYYY-MM-DD and represents a real calendar date."""
    trimmed = value.strip()
    if not _ISO_DATE_RE.fullmatch(trimmed):
        raise ValueError(f"{field_name} must be a valid date in YYYY-MM-DD format.")
    try:
        parsed = datetime.strptime(trimmed, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError(f"{field_name} must be a valid date in YYYY-MM-DD format.") from exc
    return parsed.strftime("%Y-%m-%d")


def to_decimal(amount: float | int | str | Decimal) -> Decimal:
    """Safely convert a positive numeric amount into a 2-decimal DynamoDB Decimal."""
    if isinstance(amount, bool):
        raise ValueError("Amount must be a valid number.")

    try:
        raw = Decimal(str(amount))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError("Amount must be a valid number.") from exc

    if not raw.is_finite():
        raise ValueError("Amount must be a finite number.")
    if raw <= 0:
        raise ValueError("Amount must be greater than zero.")

    try:
        quantized = raw.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except InvalidOperation as exc:
        raise ValueError("Amount exceeds the maximum allowed limit.") from exc

    if quantized <= 0:
        raise ValueError("Amount must be at least 0.01.")
    if quantized > MAX_AMOUNT:
        raise ValueError("Amount exceeds the maximum allowed limit.")

    return quantized


def decimal_to_float(value: Any) -> float:
    """Convert a DynamoDB Decimal (or numeric value) into a rounded JSON float."""
    if value is None:
        return 0.0
    if isinstance(value, Decimal):
        return float(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
    return float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def serialize_item(item: dict[str, Any]) -> dict[str, Any]:
    """Serialize a DynamoDB expense record into a JSON-ready dictionary."""
    return {
        "expense_id": str(item.get("expense_id", "")),
        "amount": decimal_to_float(item.get("amount", 0)),
        "date": str(item.get("date", "")),
        "category": str(item.get("category", "Other")),
        "note": str(item.get("note", "")) if item.get("note") is not None else "",
    }


def _handle_aws_error(exc: Exception, operation: str) -> DynamoDBServiceError:
    """Translate Boto3/Botocore exceptions into clear, non-sensitive error messages."""
    if isinstance(exc, (NoCredentialsError, PartialCredentialsError)):
        return DynamoDBServiceError(
            "AWS credentials not found or incomplete. Configure credentials via 'aws configure', "
            "an AWS_PROFILE, or environment variables.",
            status_code=503,
        )

    if isinstance(exc, ClientError):
        error_code = exc.response.get("Error", {}).get("Code", "UnknownError")
        if error_code == "ResourceNotFoundException":
            return DynamoDBServiceError(
                f"DynamoDB table '{DYNAMODB_TABLE}' was not found in region '{AWS_REGION}'.",
                status_code=404,
            )
        if error_code in (
            "AccessDeniedException",
            "UnrecognizedClientException",
            "InvalidClientTokenId",
            "SignatureDoesNotMatch",
        ):
            return DynamoDBServiceError(
                f"Access denied when attempting to {operation} table '{DYNAMODB_TABLE}'. "
                "Verify your IAM permissions and AWS credentials.",
                status_code=403,
            )
        if error_code in ("ExpiredTokenException", "ExpiredToken"):
            return DynamoDBServiceError(
                "Your AWS session token has expired. Refresh your credentials and retry.",
                status_code=401,
            )
        return DynamoDBServiceError(
            f"DynamoDB error during {operation} ({error_code}).",
            status_code=502,
        )

    if isinstance(exc, BotoCoreError):
        return DynamoDBServiceError(
            f"Unable to reach Amazon DynamoDB in region '{AWS_REGION}'. "
            "Check your network connection and AWS_REGION setting.",
            status_code=503,
        )

    return DynamoDBServiceError(
        f"Unexpected database error during {operation}.",
        status_code=500,
    )


def list_expenses(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
) -> list[dict[str, Any]]:
    """Scan DynamoDB, optionally filter by inclusive YYYY-MM-DD range, and sort newest first."""
    filter_expr = None
    if start_date and end_date:
        filter_expr = Attr("date").gte(start_date) & Attr("date").lte(end_date)
    elif start_date:
        filter_expr = Attr("date").gte(start_date)
    elif end_date:
        filter_expr = Attr("date").lte(end_date)

    scan_kwargs: dict[str, Any] = {}
    if filter_expr is not None:
        scan_kwargs["FilterExpression"] = filter_expr

    items: list[dict[str, Any]] = []
    try:
        table = _get_table()
        while True:
            response = table.scan(**scan_kwargs)
            items.extend(response.get("Items", []))
            last_key = response.get("LastEvaluatedKey")
            if not last_key:
                break
            scan_kwargs["ExclusiveStartKey"] = last_key
    except (NoCredentialsError, ClientError, BotoCoreError) as exc:
        raise _handle_aws_error(exc, "scan") from exc

    serialized = [serialize_item(item) for item in items]
    serialized.sort(key=lambda r: (r["date"], r["expense_id"]), reverse=True)
    return serialized


def calculate_totals(expenses: list[dict[str, Any]]) -> tuple[dict[str, float], float]:
    """Compute category totals and grand total using Decimal arithmetic."""
    totals: dict[str, Decimal] = {cat: Decimal("0.00") for cat in ALLOWED_CATEGORIES}
    grand_total = Decimal("0.00")

    for expense in expenses:
        amount = Decimal(str(expense.get("amount", 0))).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        category = str(expense.get("category") or "Other")
        if category not in totals:
            totals[category] = Decimal("0.00")
        totals[category] += amount
        grand_total += amount

    return (
        {cat: float(val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)) for cat, val in totals.items()},
        float(grand_total.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
    )


def create_expense(
    amount: float | int | str | Decimal,
    date_str: str,
    category: str,
    note: Optional[str] = None,
) -> dict[str, Any]:
    """Insert a new expense record into DynamoDB and return its JSON-ready representation."""
    if category not in ALLOWED_CATEGORIES:
        raise ValueError(f"Category must be one of: {', '.join(ALLOWED_CATEGORIES)}.")

    validated_date = validate_iso_date(date_str, "date")
    decimal_amount = to_decimal(amount)
    expense_id = str(uuid.uuid4())
    cleaned_note = note.strip() if note else ""

    item: dict[str, Any] = {
        "expense_id": expense_id,
        "amount": decimal_amount,
        "date": validated_date,
        "category": category,
    }
    if cleaned_note:
        item["note"] = cleaned_note

    try:
        table = _get_table()
        table.put_item(Item=item)
    except (NoCredentialsError, ClientError, BotoCoreError) as exc:
        raise _handle_aws_error(exc, "write to") from exc

    return serialize_item(item)


def delete_expense(expense_id: str) -> bool:
    """Delete an expense by partition key. Returns True if an item existed and was removed."""
    try:
        table = _get_table()
        response = table.delete_item(
            Key={"expense_id": expense_id},
            ReturnValues="ALL_OLD",
        )
    except (NoCredentialsError, ClientError, BotoCoreError) as exc:
        raise _handle_aws_error(exc, "delete from") from exc

    return bool(response.get("Attributes"))
