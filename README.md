# Personal Expense Tracker

A simple personal expense and monthly savings tracker built with **FastAPI**, **Amazon DynamoDB**, and **HTML/CSS/JS**.

## Features

- Add and delete expenses (amount, date, category, optional note)
- Filter by month (`‹` / `›`, month picker) or custom date range
- Track monthly income/budget, savings, savings rate, and budget usage *(stored locally in the browser)*
- Category-wise totals with a bar chart and summary table

## Tech Stack

- **Backend:** Python, FastAPI, Uvicorn, Pydantic, Boto3
- **Database:** Amazon DynamoDB (`PersonalExpenses`)
- **Frontend:** HTML, CSS, JavaScript

## Screenshots

### Dashboard & Monthly Savings Tracker

![Dashboard](docs/dashboard.jpg)

### Amazon DynamoDB Table

![DynamoDB Table](docs/dynamodb-table.jpg)

## Quick Start

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
aws configure
uvicorn main:app --reload
```

Open [http://localhost:8000](http://localhost:8000) (API docs at [http://localhost:8000/docs](http://localhost:8000/docs)).

To load sample data:

```powershell
python seed_data.py --dry-run
python seed_data.py
```

## API Endpoints

- `GET /api/expenses` — List expenses with optional `start_date` and `end_date`
- `POST /api/expenses` — Add a new expense
- `DELETE /api/expenses/{expense_id}` — Delete an expense by ID

## Notes

- No hardcoded AWS keys are used; Boto3 loads credentials from your local AWS configuration (`aws configure`, `AWS_PROFILE`, or IAM role).
- `.env`, `.venv/`, and local screenshots are excluded via `.gitignore`.
- An optional browser-only React preview is also included in `src/`.
