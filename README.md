# Personal Expense Tracker

A clean, full-stack personal expense and monthly savings tracker built with **Python (FastAPI)**, **Amazon DynamoDB (Boto3)**, and a lightweight **vanilla HTML, CSS, and JavaScript** frontend.

## Features

- **Expense Logging:** Add daily expenses with positive amount validation (`Decimal` half-up rounding to 2 decimal places), strict `YYYY-MM-DD` date checks, category selection (`Food`, `Travel`, `Utilities`, `Shopping`, `Education`, `Other`), and optional notes.
- **Month Switcher & Date Filtering:** Jump between months with `‹` / `›`, pick any calendar month (leap-year aware), view all dates, or apply an inclusive custom `start_date`–`end_date` range.
- **Monthly Savings Tracker:** Set a monthly income or budget target per month to automatically calculate spending, net savings (or overspend deficit), savings rate (`%`), budget usage progress bar, and a clickable month-by-month comparison table. *(Budget targets are stored locally in the browser so no extra DynamoDB table is required.)*
- **Category Breakdown:** View category-wise totals and percentage shares with a pure CSS horizontal bar chart and summary table.
- **Expense Ledger:** Browse expenses sorted newest-first with inline two-step delete confirmation and loading skeletons.
- **Zero Hardcoded Credentials:** Uses the standard AWS default credential chain via Boto3—no access keys or secrets in code or `.env`.

## Architecture

```text
Browser (static/index.html + style.css + app.js)
        │  fetch /api/expenses (GET / POST / DELETE)
        │  localStorage (monthly income / budget targets)
        ▼
FastAPI Server (main.py)
        │  Pydantic validation, Decimal totals, static file serving
        ▼
Data Access Layer (db.py)
        │  Boto3 + Decimal <-> float conversion + safe error mapping
        │  AWS default credential chain (aws configure / AWS_PROFILE / IAM role)
        ▼
Amazon DynamoDB Table: PersonalExpenses
  Partition Key: expense_id (String, UUID4)
  Attributes:    amount (Number/Decimal), date (YYYY-MM-DD), category (String), note (String, optional)
```

Everything is served from a single port (`http://localhost:8000`) because FastAPI mounts `static/` directly.

## Tech Stack

- **Backend:** Python, FastAPI, Uvicorn, Pydantic v2, Boto3, python-dotenv
- **Database:** Amazon DynamoDB (on-demand billing)
- **Frontend:** Vanilla HTML5, CSS3 (responsive layout + pure CSS charts), ES6+ JavaScript
- **Optional Preview:** React + Vite + TypeScript in `src/` (browser-only `localStorage` demo)

## Project Structure

```text
personal-expense-tracker/
├── main.py              # FastAPI routes, request validation, static file serving
├── db.py                # Boto3 DynamoDB helpers, Decimal arithmetic, error handling
├── seed_data.py         # Standalone script to seed 10 sample student expenses
├── requirements.txt     # Python dependencies
├── .env.example         # Safe environment template (no secrets)
├── .gitignore           # Excludes .env, .venv, AWS files, node_modules, local screenshots
├── static/
│   ├── index.html       # Single-page dashboard markup
│   ├── style.css        # Responsive design system and CSS bar charts
│   └── app.js           # API client, month/savings logic, XSS-safe DOM rendering
└── src/                 # Browser-only React + Vite preview (localStorage)
```

## Security & Credential Handling

- **No secrets in Git:** `.env`, `.aws/`, `credentials`, `*.pem`, `*.key`, and local `Screenshot_*` files are excluded in `.gitignore`.
- **AWS Default Credential Chain:** Configure credentials outside the repository using `aws configure`, `aws sso login`, `AWS_PROFILE`, or an IAM role.
- **Least-Privilege IAM Policy (Recommended):** Use a dedicated IAM user or role instead of the AWS root account:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "dynamodb:Scan",
        "dynamodb:PutItem",
        "dynamodb:DeleteItem"
      ],
      "Resource": "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/PersonalExpenses"
    }
  ]
}
```

- **Safe Frontend & API Practices:**
  - All dynamic DOM updates in `static/app.js` use `textContent` / `createElement` (no `innerHTML`).
  - Monetary calculations use Python `Decimal` (`ROUND_HALF_UP`) and integer-cent math on the client to avoid floating-point drift.
  - Backend error responses map Botocore/ClientError exceptions to clean HTTP status codes without leaking credentials or stack traces.
  - Request sequencing (`fetchSeq`) prevents out-of-order responses when switching months or filters quickly.

## DynamoDB Table Setup

Create a single DynamoDB table named `PersonalExpenses` with partition key `expense_id` (String):

```powershell
aws dynamodb create-table `
  --table-name PersonalExpenses `
  --attribute-definitions AttributeName=expense_id,AttributeType=S `
  --key-schema AttributeName=expense_id,KeyType=HASH `
  --billing-mode PAY_PER_REQUEST `
  --region ap-southeast-2
```

## Quick Start

### Windows (PowerShell)

```powershell
# 1. Create and activate virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install Python dependencies
pip install -r requirements.txt

# 3. Create .env from template (region & table name only — no keys)
Copy-Item .env.example .env

# 4. Configure AWS credentials via default credential chain
aws configure
# Or select a named profile:
# $env:AWS_PROFILE = "your-profile-name"

# 5. (Optional) Preview and seed 10 sample student expenses
python seed_data.py --dry-run
python seed_data.py

# 6. Run the FastAPI server
uvicorn main:app --reload
```

### macOS / Linux (Bash)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
aws configure
python seed_data.py --dry-run
uvicorn main:app --reload
```

Open [http://localhost:8000](http://localhost:8000) for the app and [http://localhost:8000/docs](http://localhost:8000/docs) for interactive OpenAPI documentation.

## API Reference

| Method | Endpoint | Status | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/expenses?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD` | `200` | Returns sorted `expenses`, `category_totals`, `grand_total`, `count`, and applied `filters`. |
| `POST` | `/api/expenses` | `201` | Validates `amount` (`0.01`–`1,000,000,000`), `date` (`YYYY-MM-DD`), `category`, and optional `note` (max 240 chars); stores in DynamoDB. |
| `DELETE` | `/api/expenses/{expense_id}` | `200` / `404` | Deletes the expense by UUID4 partition key (`400` on invalid UUID, `404` if not found). |

## Optional Browser-Only Preview (`src/`)

The repository also includes a standalone React + Vite + TypeScript preview in `src/` backed by `localStorage` so the UI and monthly savings tracker can be explored without AWS credentials:

```bash
npm install
npm run dev
```

When running locally with `uvicorn main:app --reload`, FastAPI serves `static/` and connects directly to Amazon DynamoDB.
