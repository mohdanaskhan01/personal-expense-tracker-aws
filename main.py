"""FastAPI backend for the Personal Expense Tracker application."""

from __future__ import annotations

import uuid
from pathlib import Path
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

import db

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

CategoryType = Literal[
    "Food",
    "Travel",
    "Utilities",
    "Shopping",
    "Education",
    "Other",
]


class ExpenseCreate(BaseModel):
    amount: float = Field(..., description="Positive expense amount")
    date: str = Field(..., description="Expense date in YYYY-MM-DD format")
    category: CategoryType = Field(..., description="Expense category")
    note: Optional[str] = Field(default="", max_length=240, description="Optional short note")

    @field_validator("amount", mode="before")
    @classmethod
    def reject_bool_amount(cls, value):
        if isinstance(value, bool):
            raise ValueError("Amount must be a valid number.")
        return value

    @field_validator("amount")
    @classmethod
    def check_positive_amount(cls, value: float) -> float:
        return float(db.to_decimal(value))

    @field_validator("date")
    @classmethod
    def check_date_format(cls, value: str) -> str:
        return db.validate_iso_date(value, "date")

    @field_validator("note")
    @classmethod
    def clean_note(cls, value: Optional[str]) -> str:
        return value.strip() if value else ""


class ExpenseItem(BaseModel):
    expense_id: str
    amount: float
    date: str
    category: str
    note: str = ""


class ExpenseFilters(BaseModel):
    start_date: Optional[str] = None
    end_date: Optional[str] = None


class ExpensesResponse(BaseModel):
    expenses: list[ExpenseItem]
    category_totals: dict[str, float]
    grand_total: float
    count: int
    filters: ExpenseFilters


class DeleteResponse(BaseModel):
    deleted: bool
    expense_id: str


app = FastAPI(
    title="Personal Expense Tracker",
    description="Single-user expense tracker backed by Amazon DynamoDB.",
    version="1.0.0",
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/", include_in_schema=False)
def serve_index() -> FileResponse:
    """Serve the single-page vanilla frontend."""
    index_path = STATIC_DIR / "index.html"
    if not index_path.is_file():
        raise HTTPException(status_code=404, detail="Frontend assets not found.")
    return FileResponse(str(index_path))


@app.get("/api/expenses", response_model=ExpensesResponse)
def get_expenses(
    start_date: Optional[str] = Query(default=None, description="Inclusive start date (YYYY-MM-DD)"),
    end_date: Optional[str] = Query(default=None, description="Inclusive end date (YYYY-MM-DD)"),
) -> ExpensesResponse:
    """List expenses with optional date-range filtering plus category and grand totals."""
    valid_start: Optional[str] = None
    valid_end: Optional[str] = None

    try:
        if start_date and start_date.strip():
            valid_start = db.validate_iso_date(start_date, "start_date")
        if end_date and end_date.strip():
            valid_end = db.validate_iso_date(end_date, "end_date")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if valid_start and valid_end and valid_start > valid_end:
        raise HTTPException(
            status_code=400,
            detail="start_date cannot be later than end_date.",
        )

    try:
        expenses = db.list_expenses(start_date=valid_start, end_date=valid_end)
    except db.DynamoDBServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    category_totals, grand_total = db.calculate_totals(expenses)

    return ExpensesResponse(
        expenses=[ExpenseItem(**item) for item in expenses],
        category_totals=category_totals,
        grand_total=grand_total,
        count=len(expenses),
        filters=ExpenseFilters(start_date=valid_start, end_date=valid_end),
    )


@app.post("/api/expenses", response_model=ExpenseItem, status_code=201)
def add_expense(payload: ExpenseCreate) -> ExpenseItem:
    """Validate and save a new expense record to DynamoDB."""
    try:
        created = db.create_expense(
            amount=payload.amount,
            date_str=payload.date,
            category=payload.category,
            note=payload.note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except db.DynamoDBServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return ExpenseItem(**created)


@app.delete("/api/expenses/{expense_id}", response_model=DeleteResponse)
def remove_expense(expense_id: str) -> DeleteResponse:
    """Delete an expense record by its UUID partition key."""
    try:
        normalized_id = str(uuid.UUID(expense_id.strip()))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid expense_id format.") from exc

    try:
        deleted = db.delete_expense(normalized_id)
    except db.DynamoDBServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if not deleted:
        raise HTTPException(status_code=404, detail="Expense not found.")

    return DeleteResponse(deleted=True, expense_id=normalized_id)
