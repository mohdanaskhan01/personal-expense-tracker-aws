"""Standalone script to seed sample student expenses into Amazon DynamoDB.

Usage:
    python seed_data.py
    python seed_data.py --dry-run
"""

from __future__ import annotations

import argparse
import sys
from datetime import date, timedelta

import db


def build_sample_expenses() -> list[dict[str, object]]:
    """Return 10 sample student food, travel, utilities, shopping, and education records."""
    today = date.today()
    return [
        {
            "amount": 120.00,
            "date": today.isoformat(),
            "category": "Food",
            "note": "Campus canteen chai and masala dosa",
        },
        {
            "amount": 40.00,
            "date": today.isoformat(),
            "category": "Travel",
            "note": "Student metro fare to university",
        },
        {
            "amount": 220.00,
            "date": (today - timedelta(days=1)).isoformat(),
            "category": "Food",
            "note": "Veg thali dinner near library",
        },
        {
            "amount": 180.00,
            "date": (today - timedelta(days=2)).isoformat(),
            "category": "Education",
            "note": "Lecture slides printing and spiral binding",
        },
        {
            "amount": 850.00,
            "date": (today - timedelta(days=3)).isoformat(),
            "category": "Food",
            "note": "Weekly groceries and fresh produce",
        },
        {
            "amount": 140.00,
            "date": (today - timedelta(days=4)).isoformat(),
            "category": "Travel",
            "note": "Return local train trip for study group",
        },
        {
            "amount": 349.00,
            "date": (today - timedelta(days=5)).isoformat(),
            "category": "Utilities",
            "note": "Prepaid mobile data plan recharge",
        },
        {
            "amount": 599.00,
            "date": (today - timedelta(days=7)).isoformat(),
            "category": "Shopping",
            "note": "Notebook pack, highlighters, and USB-C cable",
        },
        {
            "amount": 160.00,
            "date": (today - timedelta(days=9)).isoformat(),
            "category": "Food",
            "note": "Sandwich combo between afternoon labs",
        },
        {
            "amount": 650.00,
            "date": (today - timedelta(days=12)).isoformat(),
            "category": "Travel",
            "note": "Shared cab to station to visit home",
        },
    ]


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Seed sample student expenses into the DynamoDB PersonalExpenses table."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print the sample records without writing to DynamoDB.",
    )
    args = parser.parse_args()

    samples = build_sample_expenses()

    if args.dry_run:
        print(f"Dry run: {len(samples)} sample expenses prepared for table '{db.DYNAMODB_TABLE}':")
        for idx, item in enumerate(samples, start=1):
            print(
                f"  {idx:2d}. {item['date']} | {item['category']:<10} | "
                f"₹{item['amount']:>7.2f} | {item['note']}"
            )
        return 0

    print(
        f"Seeding {len(samples)} sample expenses into '{db.DYNAMODB_TABLE}' "
        f"(region: {db.AWS_REGION})..."
    )

    inserted = 0
    for item in samples:
        try:
            created = db.create_expense(
                amount=item["amount"],  # type: ignore[arg-type]
                date_str=str(item["date"]),
                category=str(item["category"]),
                note=str(item["note"]),
            )
            inserted += 1
            print(
                f"  Inserted {created['expense_id'][:8]} | {created['date']} | "
                f"{created['category']:<10} | ₹{created['amount']:>7.2f} | {created['note']}"
            )
        except (db.DynamoDBServiceError, ValueError) as exc:
            print(f"\nError inserting sample expense: {exc}", file=sys.stderr)
            print(f"Completed {inserted}/{len(samples)} inserts before stopping.", file=sys.stderr)
            return 1

    print(f"\nDone. Inserted {inserted} sample expenses into '{db.DYNAMODB_TABLE}'.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
