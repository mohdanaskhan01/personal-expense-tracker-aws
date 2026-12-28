/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from "react";

type Category =
  | "Food"
  | "Travel"
  | "Utilities"
  | "Shopping"
  | "Education"
  | "Other";

interface Expense {
  expense_id: string;
  amount: number;
  date: string;
  category: Category;
  note: string;
}

const CATEGORIES: Category[] = [
  "Food",
  "Travel",
  "Utilities",
  "Shopping",
  "Education",
  "Other",
];

const CATEGORY_BAR_CLASS: Record<Category, string> = {
  Food: "bg-[#0f766e]",
  Travel: "bg-[#2563eb]",
  Utilities: "bg-[#d97706]",
  Shopping: "bg-[#7c3aed]",
  Education: "bg-[#0891b2]",
  Other: "bg-[#64748b]",
};

const STORAGE_KEY = "personal_expense_tracker_preview_v2_inr";
const BUDGET_STORAGE_KEY = "personal_expense_tracker_monthly_budgets_v1";
const MAX_AMOUNT = 1_000_000_000;

const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const monthLabelFormatter = new Intl.DateTimeFormat("en-IN", {
  month: "long",
  year: "numeric",
});

function formatCurrency(value: number): string {
  return currencyFormatter.format(Number.isFinite(value) ? value : 0);
}

function getCurrentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function getMonthRange(monthKey: string): { start: string; end: string } {
  const [yearStr, monthStr] = monthKey.split("-");
  const lastDay = new Date(Number(yearStr), Number(monthStr), 0).getDate();
  return {
    start: `${yearStr}-${monthStr}-01`,
    end: `${yearStr}-${monthStr}-${String(lastDay).padStart(2, "0")}`,
  };
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [yearStr, monthStr] = monthKey.split("-");
  const total = Number(yearStr) * 12 + (Number(monthStr) - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12) + 1;
  return `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}`;
}

function detectFullMonth(startDate: string, endDate: string): string {
  if (!startDate || !endDate || !/^\d{4}-\d{2}-01$/.test(startDate)) return "";
  const monthKey = startDate.slice(0, 7);
  return endDate === getMonthRange(monthKey).end ? monthKey : "";
}

function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [yearStr, monthStr] = monthKey.split("-");
  return monthLabelFormatter.format(new Date(Number(yearStr), Number(monthStr) - 1, 1));
}

function loadMonthlyBudgets(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(BUDGET_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const clean: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (
        /^\d{4}-\d{2}$/.test(key) &&
        typeof val === "number" &&
        Number.isFinite(val) &&
        val > 0 &&
        val <= MAX_AMOUNT
      ) {
        clean[key] = roundCents(val);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function getIsoDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function createSampleExpenses(): Expense[] {
  return [
    {
      expense_id: "sample-01",
      amount: 120.0,
      date: getIsoDaysAgo(0),
      category: "Food",
      note: "Campus canteen chai and masala dosa",
    },
    {
      expense_id: "sample-02",
      amount: 40.0,
      date: getIsoDaysAgo(0),
      category: "Travel",
      note: "Student metro fare to university",
    },
    {
      expense_id: "sample-03",
      amount: 220.0,
      date: getIsoDaysAgo(1),
      category: "Food",
      note: "Veg thali dinner near library",
    },
    {
      expense_id: "sample-04",
      amount: 180.0,
      date: getIsoDaysAgo(2),
      category: "Education",
      note: "Lecture slides printing and spiral binding",
    },
    {
      expense_id: "sample-05",
      amount: 850.0,
      date: getIsoDaysAgo(3),
      category: "Food",
      note: "Weekly groceries and fresh produce",
    },
    {
      expense_id: "sample-06",
      amount: 140.0,
      date: getIsoDaysAgo(4),
      category: "Travel",
      note: "Return local train trip for study group",
    },
    {
      expense_id: "sample-07",
      amount: 349.0,
      date: getIsoDaysAgo(5),
      category: "Utilities",
      note: "Prepaid mobile data plan recharge",
    },
    {
      expense_id: "sample-08",
      amount: 599.0,
      date: getIsoDaysAgo(7),
      category: "Shopping",
      note: "Notebook pack, highlighters, and USB-C cable",
    },
    {
      expense_id: "sample-09",
      amount: 160.0,
      date: getIsoDaysAgo(9),
      category: "Food",
      note: "Sandwich combo between afternoon labs",
    },
    {
      expense_id: "sample-10",
      amount: 650.0,
      date: getIsoDaysAgo(12),
      category: "Travel",
      note: "Shared cab to station to visit home",
    },
  ];
}

function loadInitialExpenses(): Expense[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createSampleExpenses();
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return createSampleExpenses();
    }
    return parsed.filter(
      (item): item is Expense =>
        item &&
        typeof item.expense_id === "string" &&
        typeof item.amount === "number" &&
        Number.isFinite(item.amount) &&
        item.amount > 0 &&
        typeof item.date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
        CATEGORIES.includes(item.category) &&
        typeof item.note === "string"
    );
  } catch {
    return createSampleExpenses();
  }
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `exp-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON * Math.max(1, Math.abs(value))) * 100) / 100;
}

export default function App() {
  const [expenses, setExpenses] = useState<Expense[]>(loadInitialExpenses);
  const [monthlyBudgets, setMonthlyBudgets] = useState<Record<string, number>>(loadMonthlyBudgets);

  const [draftStart, setDraftStart] = useState("");
  const [draftEnd, setDraftEnd] = useState("");
  const [appliedStart, setAppliedStart] = useState("");
  const [appliedEnd, setAppliedEnd] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [savingsMonth, setSavingsMonth] = useState(() => getCurrentMonthKey());
  const [budgetInput, setBudgetInput] = useState(() => {
    const current = loadMonthlyBudgets()[getCurrentMonthKey()];
    return current ? current.toFixed(2) : "";
  });
  const [budgetFeedback, setBudgetFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [filterError, setFilterError] = useState("");

  const [amountInput, setAmountInput] = useState("");
  const [dateInput, setDateInput] = useState(() => getIsoDaysAgo(0));
  const [categoryInput, setCategoryInput] = useState<Category>("Food");
  const [noteInput, setNoteInput] = useState("");
  const [formFeedback, setFormFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const amountInputRef = useRef<HTMLInputElement>(null);
  const budgetInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(expenses));
    } catch {
      // Ignore storage quota errors in restricted iframe contexts.
    }
  }, [expenses]);

  useEffect(() => {
    try {
      window.localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify(monthlyBudgets));
    } catch {
      // Ignore storage quota errors in restricted iframe contexts.
    }
  }, [monthlyBudgets]);

  useEffect(() => {
    const val = monthlyBudgets[savingsMonth];
    setBudgetInput(val ? val.toFixed(2) : "");
  }, [savingsMonth, monthlyBudgets]);

  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((item) => {
        if (appliedStart && item.date < appliedStart) return false;
        if (appliedEnd && item.date > appliedEnd) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.expense_id.localeCompare(a.expense_id);
      });
  }, [expenses, appliedStart, appliedEnd]);

  const { categoryTotals, grandTotal, sortedCategories, maxCategoryTotal } = useMemo(() => {
    const totals: Record<Category, number> = {
      Food: 0,
      Travel: 0,
      Utilities: 0,
      Shopping: 0,
      Education: 0,
      Other: 0,
    };
    let grandCents = 0;

    for (const item of filteredExpenses) {
      const cents = Math.round(item.amount * 100);
      totals[item.category] = (totals[item.category] || 0) + cents;
      grandCents += cents;
    }

    const roundedTotals: Record<Category, number> = {
      Food: totals.Food / 100,
      Travel: totals.Travel / 100,
      Utilities: totals.Utilities / 100,
      Shopping: totals.Shopping / 100,
      Education: totals.Education / 100,
      Other: totals.Other / 100,
    };

    const sorted = CATEGORIES.map((category) => ({
      category,
      total: roundedTotals[category],
    })).sort((a, b) => b.total - a.total);

    return {
      categoryTotals: roundedTotals,
      grandTotal: grandCents / 100,
      sortedCategories: sorted,
      maxCategoryTotal: sorted[0]?.total ?? 0,
    };
  }, [filteredExpenses]);

  const monthlyRows = useMemo(() => {
    const buckets = new Map<string, { monthKey: string; spentCents: number; count: number }>();

    const ensureBucket = (monthKey: string) => {
      let existing = buckets.get(monthKey);
      if (!existing) {
        existing = { monthKey, spentCents: 0, count: 0 };
        buckets.set(monthKey, existing);
      }
      return existing;
    };

    ensureBucket(getCurrentMonthKey());
    ensureBucket(savingsMonth);
    for (const key of Object.keys(monthlyBudgets)) {
      ensureBucket(key);
    }

    for (const item of expenses) {
      if (item.date.length < 7) continue;
      const monthKey = item.date.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(monthKey)) continue;
      const bucket = ensureBucket(monthKey);
      bucket.spentCents += Math.round(item.amount * 100);
      bucket.count += 1;
    }

    return [...buckets.values()]
      .map((bucket) => {
        const spent = bucket.spentCents / 100;
        const income = monthlyBudgets[bucket.monthKey] ?? null;
        const hasIncome = income !== null && Number.isFinite(income) && income > 0;
        const incomeCents = hasIncome ? Math.round(income * 100) : 0;
        return {
          monthKey: bucket.monthKey,
          label: formatMonthLabel(bucket.monthKey),
          count: bucket.count,
          spent,
          income: hasIncome ? income : null,
          savings: hasIncome ? (incomeCents - bucket.spentCents) / 100 : null,
          savedPct: hasIncome ? ((incomeCents - bucket.spentCents) / incomeCents) * 100 : null,
        };
      })
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [expenses, monthlyBudgets, savingsMonth]);

  const maxMonthlySpent = useMemo(
    () => monthlyRows.reduce((max, r) => Math.max(max, r.spent), 0),
    [monthlyRows]
  );

  const activeSavingsRow = useMemo(
    () =>
      monthlyRows.find((r) => r.monthKey === savingsMonth) ?? {
        monthKey: savingsMonth,
        label: formatMonthLabel(savingsMonth),
        count: 0,
        spent: 0,
        income: null,
        savings: null,
        savedPct: null,
      },
    [monthlyRows, savingsMonth]
  );

  const filterDescription = useMemo(() => {
    if (selectedMonth) return formatMonthLabel(selectedMonth);
    if (appliedStart && appliedEnd) return `${appliedStart} to ${appliedEnd}`;
    if (appliedStart) return `From ${appliedStart}`;
    if (appliedEnd) return `Through ${appliedEnd}`;
    return "All dates";
  }, [selectedMonth, appliedStart, appliedEnd]);

  const hasActiveFilter = Boolean(appliedStart || appliedEnd);

  function focusAddForm() {
    amountInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    amountInputRef.current?.focus();
  }

  function handleAddExpense(event: React.FormEvent) {
    event.preventDefault();
    setFormFeedback(null);

    const parsedAmount = Number(amountInput.trim());
    if (!amountInput.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormFeedback({
        type: "error",
        message: "Enter a valid positive amount greater than ₹0.00.",
      });
      amountInputRef.current?.focus();
      return;
    }

    const roundedAmount = roundCents(parsedAmount);
    if (roundedAmount <= 0) {
      setFormFeedback({
        type: "error",
        message: "Amount must be at least ₹0.01.",
      });
      amountInputRef.current?.focus();
      return;
    }

    if (roundedAmount > 1_000_000_000) {
      setFormFeedback({
        type: "error",
        message: "Amount exceeds the maximum allowed limit.",
      });
      amountInputRef.current?.focus();
      return;
    }

    if (!dateInput || !/^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
      setFormFeedback({
        type: "error",
        message: "Choose a valid date for this expense.",
      });
      return;
    }

    const outsideFilter =
      (Boolean(appliedStart) && dateInput < appliedStart) ||
      (Boolean(appliedEnd) && dateInput > appliedEnd);

    const newExpense: Expense = {
      expense_id: generateId(),
      amount: roundedAmount,
      date: dateInput,
      category: categoryInput,
      note: noteInput.trim().slice(0, 240),
    };

    setExpenses((prev) => [newExpense, ...prev]);
    setAmountInput("");
    setNoteInput("");
    setFormFeedback({
      type: "success",
      message: `Saved ${formatCurrency(roundedAmount)} under ${categoryInput}${
        outsideFilter ? " (outside the active date filter)" : ""
      }.`,
    });
  }

  function selectMonth(monthKey: string) {
    if (!/^\d{4}-\d{2}$/.test(monthKey)) return;
    const range = getMonthRange(monthKey);
    setFilterError("");
    setBudgetFeedback(null);
    setSelectedMonth(monthKey);
    setSavingsMonth(monthKey);
    setDraftStart(range.start);
    setDraftEnd(range.end);
    setAppliedStart(range.start);
    setAppliedEnd(range.end);
    setDateInput(monthKey === getCurrentMonthKey() ? getIsoDaysAgo(0) : range.start);
    setPendingDeleteId(null);
  }

  function handleSaveBudget(event: React.FormEvent) {
    event.preventDefault();
    setBudgetFeedback(null);
    const label = formatMonthLabel(savingsMonth);
    const trimmed = budgetInput.trim();

    if (!trimmed) {
      setMonthlyBudgets((prev) => {
        const next = { ...prev };
        delete next[savingsMonth];
        return next;
      });
      setBudgetFeedback({ type: "success", message: `Cleared income / budget for ${label}.` });
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setBudgetFeedback({
        type: "error",
        message: "Enter a valid non-negative income or budget amount.",
      });
      budgetInputRef.current?.focus();
      return;
    }

    const rounded = roundCents(parsed);
    if (rounded > MAX_AMOUNT) {
      setBudgetFeedback({
        type: "error",
        message: "Amount exceeds the maximum allowed limit.",
      });
      budgetInputRef.current?.focus();
      return;
    }

    if (rounded === 0) {
      setMonthlyBudgets((prev) => {
        const next = { ...prev };
        delete next[savingsMonth];
        return next;
      });
      setBudgetInput("");
      setBudgetFeedback({ type: "success", message: `Cleared income / budget for ${label}.` });
      return;
    }

    setMonthlyBudgets((prev) => ({ ...prev, [savingsMonth]: rounded }));
    setBudgetInput(rounded.toFixed(2));
    setBudgetFeedback({
      type: "success",
      message: `Saved ${formatCurrency(rounded)} budget for ${label}.`,
    });
  }

  function handleClearBudget() {
    const label = formatMonthLabel(savingsMonth);
    setMonthlyBudgets((prev) => {
      const next = { ...prev };
      delete next[savingsMonth];
      return next;
    });
    setBudgetInput("");
    setBudgetFeedback({ type: "success", message: `Cleared income / budget for ${label}.` });
  }

  function handleApplyFilter(event: React.FormEvent) {
    event.preventDefault();
    if (draftStart && draftEnd && draftStart > draftEnd) {
      setFilterError("Start date cannot be later than end date.");
      return;
    }
    setFilterError("");
    setBudgetFeedback(null);
    const fullMonth = detectFullMonth(draftStart, draftEnd);
    setSelectedMonth(fullMonth);
    if (fullMonth) {
      setSavingsMonth(fullMonth);
    } else if (draftStart && /^\d{4}-\d{2}/.test(draftStart)) {
      setSavingsMonth(draftStart.slice(0, 7));
    }
    setAppliedStart(draftStart);
    setAppliedEnd(draftEnd);
    setPendingDeleteId(null);
  }

  function handleResetFilter() {
    setDraftStart("");
    setDraftEnd("");
    setAppliedStart("");
    setAppliedEnd("");
    setSelectedMonth("");
    setSavingsMonth(getCurrentMonthKey());
    setBudgetFeedback(null);
    setFilterError("");
    setPendingDeleteId(null);
  }

  function handleDeleteExpense(expenseId: string) {
    setExpenses((prev) => prev.filter((item) => item.expense_id !== expenseId));
    setPendingDeleteId(null);
  }

  function handleRestoreSamples() {
    setExpenses(createSampleExpenses());
    handleResetFilter();
    setFormFeedback(null);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f8fa] text-[#111827]">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-[#e4e7ec]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-[60px] flex items-center justify-between gap-8">
          <a
            href="#overview"
            className="text-[16px] font-bold tracking-[-0.02em] text-[#111827] whitespace-nowrap shrink-0"
          >
            Personal Expense Tracker
          </a>

          <nav
            aria-label="Dashboard sections"
            className="hidden sm:flex items-center gap-6 text-[13px] font-medium text-[#475467]"
          >
            <a
              href="#overview"
              className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <a
              href="#months"
              className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0"
            >
              Months
            </a>
            <a
              href="#categories"
              className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0"
            >
              Categories
            </a>
            <a
              href="#ledger"
              className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0"
            >
              Expenses
            </a>
          </nav>

          <button
            type="button"
            onClick={focusAddForm}
            className="h-10 px-4 rounded-[6px] bg-[#0f766e] hover:bg-[#0d645e] text-white text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f766e] cursor-pointer"
          >
            Add Expense
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 pt-7 pb-12 flex flex-col gap-6">
        {filterError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 px-4 py-3 rounded-[10px] bg-[#fef3f2] border border-[#fecdca] text-[#b42318] text-[13px]"
          >
            <span>{filterError}</span>
            <button
              type="button"
              onClick={() => setFilterError("")}
              className="text-[12px] font-semibold px-2 py-1 rounded-[6px] hover:bg-[#b42318]/10 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <section
          id="overview"
          aria-labelledby="grand-total-label"
          className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#e4e7ec]"
        >
          <div>
            <p id="grand-total-label" className="text-[13px] font-medium text-[#667085] mb-1">
              Total spending
            </p>
            <p className="font-mono tabular-nums text-[clamp(2rem,4vw,2.75rem)] font-medium tracking-[-0.03em] leading-[1.1] text-[#111827]">
              {formatCurrency(grandTotal)}
            </p>
            <p className="mt-2 text-[13px] text-[#667085]">
              <span>
                {filteredExpenses.length}{" "}
                {filteredExpenses.length === 1 ? "expense" : "expenses"}
              </span>
              <span aria-hidden="true" className="mx-2">
                ·
              </span>
              <span>{filterDescription}</span>
            </p>
          </div>

          <div className="flex flex-col lg:items-end gap-3">
            <div className="flex items-end flex-wrap gap-2" role="group" aria-label="Filter by month">
              <button
                type="button"
                aria-label="Previous month"
                title="Previous month"
                onClick={() =>
                  selectMonth(shiftMonthKey(selectedMonth || savingsMonth || getCurrentMonthKey(), -1))
                }
                className="h-10 w-10 rounded-[6px] border border-[#d0d5dd] bg-white hover:bg-[#f2f4f7] text-[18px] leading-none text-[#111827] cursor-pointer"
              >
                ‹
              </button>
              <div className="flex flex-col gap-1.5 flex-1 sm:flex-none sm:min-w-[170px]">
                <label htmlFor="month-picker" className="text-[12px] font-semibold text-[#475467]">
                  Month
                </label>
                <input
                  type="month"
                  id="month-picker"
                  value={selectedMonth}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value) {
                      selectMonth(value);
                    } else {
                      handleResetFilter();
                    }
                  }}
                  className="h-10 px-3 rounded-[6px] border border-[#d0d5dd] bg-white text-[14px] text-[#111827] hover:border-[#98a2b3] focus-visible:outline-none focus-visible:border-[#0f766e] focus-visible:ring-3 focus-visible:ring-[#0f766e]/15"
                />
              </div>
              <button
                type="button"
                aria-label="Next month"
                title="Next month"
                onClick={() =>
                  selectMonth(shiftMonthKey(selectedMonth || savingsMonth || getCurrentMonthKey(), 1))
                }
                className="h-10 w-10 rounded-[6px] border border-[#d0d5dd] bg-white hover:bg-[#f2f4f7] text-[18px] leading-none text-[#111827] cursor-pointer"
              >
                ›
              </button>
              <button
                type="button"
                onClick={handleResetFilter}
                className="h-10 px-3 rounded-[6px] bg-transparent hover:bg-[#f2f4f7] text-[13px] font-semibold text-[#475467] hover:text-[#111827] whitespace-nowrap cursor-pointer"
              >
                All months
              </button>
            </div>

            <form
              onSubmit={handleApplyFilter}
              aria-label="Filter expenses by date range"
              className="flex flex-col sm:flex-row sm:items-end gap-3"
            >
              <div className="flex flex-col gap-1.5 sm:min-w-[152px]">
                <label htmlFor="filter-start" className="text-[12px] font-semibold text-[#475467]">
                  Start date
                </label>
                <input
                  type="date"
                  id="filter-start"
                  value={draftStart}
                  onChange={(e) => setDraftStart(e.target.value)}
                  className="h-10 px-3 rounded-[6px] border border-[#d0d5dd] bg-white text-[14px] text-[#111827] hover:border-[#98a2b3] focus-visible:outline-none focus-visible:border-[#0f766e] focus-visible:ring-3 focus-visible:ring-[#0f766e]/15"
                />
              </div>

              <div className="flex flex-col gap-1.5 sm:min-w-[152px]">
                <label htmlFor="filter-end" className="text-[12px] font-semibold text-[#475467]">
                  End date
                </label>
                <input
                  type="date"
                  id="filter-end"
                  value={draftEnd}
                  onChange={(e) => setDraftEnd(e.target.value)}
                  className="h-10 px-3 rounded-[6px] border border-[#d0d5dd] bg-white text-[14px] text-[#111827] hover:border-[#98a2b3] focus-visible:outline-none focus-visible:border-[#0f766e] focus-visible:ring-3 focus-visible:ring-[#0f766e]/15"
                />
              </div>

              <div className="grid grid-cols-2 sm:flex items-center gap-2">
                <button
                  type="submit"
                  className="h-10 px-4 rounded-[6px] border border-[#d0d5dd] bg-white hover:bg-[#f2f4f7] text-[13px] font-semibold text-[#111827] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={handleResetFilter}
                  className="h-10 px-4 rounded-[6px] bg-transparent hover:bg-[#f2f4f7] text-[13px] font-semibold text-[#475467] hover:text-[#111827] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </form>
          </div>
        </section>

        <section
          id="months"
          aria-labelledby="months-heading"
          className="bg-white border border-[#e4e7ec] rounded-[10px] p-6 flex flex-col gap-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2
                id="months-heading"
                className="text-[17px] font-semibold tracking-[-0.015em] text-[#111827]"
              >
                Monthly savings tracker
              </h2>
              <p className="mt-0.5 text-[13px] text-[#667085]">
                Set a monthly income or budget to track spending and savings by month. Saved locally in this browser.
              </p>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#f0fdfa] text-[#0f766e] text-[12px] font-semibold whitespace-nowrap">
              {activeSavingsRow.label}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)] gap-5 items-center">
            <form onSubmit={handleSaveBudget} className="flex flex-col gap-2.5" noValidate>
              <label
                htmlFor="monthly-income-input"
                className="text-[12px] font-semibold text-[#475467]"
              >
                Income / budget for {activeSavingsRow.label} (₹)
              </label>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <input
                  ref={budgetInputRef}
                  type="number"
                  id="monthly-income-input"
                  step="0.01"
                  min="0"
                  max="1000000000"
                  placeholder="e.g. 15000.00"
                  inputMode="decimal"
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value)}
                  className="flex-1 min-w-[160px] h-10 px-3 rounded-[6px] border border-[#d0d5dd] bg-white font-mono tabular-nums text-[14px] text-[#111827] hover:border-[#98a2b3] focus-visible:outline-none focus-visible:border-[#0f766e] focus-visible:ring-3 focus-visible:ring-[#0f766e]/15"
                />
                <button
                  type="submit"
                  className="h-10 px-4 rounded-[6px] bg-[#0f766e] hover:bg-[#0d645e] text-white text-[13px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={handleClearBudget}
                  className="h-10 px-3 rounded-[6px] bg-transparent hover:bg-[#f2f4f7] text-[13px] font-semibold text-[#475467] whitespace-nowrap cursor-pointer"
                >
                  Clear
                </button>
              </div>
              {budgetFeedback && (
                <p
                  role="status"
                  aria-live="polite"
                  className={`text-[13px] font-medium px-3 py-2 rounded-[6px] ${
                    budgetFeedback.type === "success"
                      ? "bg-[#ecfdf3] text-[#067647]"
                      : "bg-[#fef3f2] text-[#b42318]"
                  }`}
                >
                  {budgetFeedback.message}
                </p>
              )}
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="border border-[#e4e7ec] rounded-[6px] bg-[#fafbfc] px-4 py-3.5 flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-[#667085]">Income / budget</span>
                <span
                  className={`font-mono tabular-nums text-[18px] font-medium tracking-[-0.02em] ${
                    activeSavingsRow.income !== null ? "text-[#111827]" : "text-[#667085]"
                  }`}
                >
                  {activeSavingsRow.income !== null
                    ? formatCurrency(activeSavingsRow.income)
                    : "Not set"}
                </span>
              </div>

              <div className="border border-[#e4e7ec] rounded-[6px] bg-[#fafbfc] px-4 py-3.5 flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-[#667085]">Spent</span>
                <span className="font-mono tabular-nums text-[18px] font-medium tracking-[-0.02em] text-[#111827]">
                  {formatCurrency(activeSavingsRow.spent)}
                </span>
              </div>

              <div className="border border-[#e4e7ec] rounded-[6px] bg-[#fafbfc] px-4 py-3.5 flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-[#667085]">Savings</span>
                <span
                  className={`font-mono tabular-nums text-[18px] font-medium tracking-[-0.02em] ${
                    activeSavingsRow.savings === null
                      ? "text-[#667085]"
                      : activeSavingsRow.savings >= 0
                      ? "text-[#067647]"
                      : "text-[#b42318]"
                  }`}
                >
                  {activeSavingsRow.savings !== null
                    ? formatCurrency(activeSavingsRow.savings)
                    : "—"}
                </span>
                <span
                  className={`text-[12px] ${
                    activeSavingsRow.savings === null
                      ? "text-[#667085]"
                      : activeSavingsRow.savings >= 0
                      ? "text-[#067647]"
                      : "text-[#b42318]"
                  }`}
                >
                  {activeSavingsRow.savings === null
                    ? "Set income to track savings"
                    : activeSavingsRow.savings >= 0
                    ? `${activeSavingsRow.savedPct!.toFixed(1)}% saved`
                    : `Over budget by ${formatCurrency(Math.abs(activeSavingsRow.savings))}`}
                </span>
              </div>
            </div>
          </div>

          {activeSavingsRow.income !== null && (() => {
            const usageRatio =
              activeSavingsRow.income > 0 ? activeSavingsRow.spent / activeSavingsRow.income : 0;
            const barClass =
              usageRatio > 1
                ? "bg-[#b42318]"
                : usageRatio >= 0.8
                ? "bg-[#d97706]"
                : "bg-[#0f766e]";
            return (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[12px] text-[#475467]">
                  <span>{activeSavingsRow.label} budget usage</span>
                  <span className="font-mono tabular-nums">{(usageRatio * 100).toFixed(1)}%</span>
                </div>
                <div className="h-3 rounded-full bg-[#f2f4f7] overflow-hidden">
                  <div
                    className={`h-full w-full rounded-full origin-left transition-transform duration-200 ease-out ${barClass}`}
                    style={{ transform: `scaleX(${Math.max(0, Math.min(1, usageRatio))})` }}
                  />
                </div>
              </div>
            );
          })()}

          <div className="pt-3 border-t border-[#e4e7ec] overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] text-[12px] font-semibold text-[#667085]">
                  <th scope="col" className="py-2 px-2.5">
                    Month
                  </th>
                  <th scope="col" className="py-2 px-2.5 text-right">
                    Entries
                  </th>
                  <th scope="col" className="py-2 px-2.5">
                    Spending trend
                  </th>
                  <th scope="col" className="py-2 px-2.5 text-right">
                    Spent
                  </th>
                  <th scope="col" className="py-2 px-2.5 text-right">
                    Income / Budget
                  </th>
                  <th scope="col" className="py-2 px-2.5 text-right">
                    Savings
                  </th>
                  <th scope="col" className="py-2 px-2.5 text-right">
                    Saved %
                  </th>
                </tr>
              </thead>
              <tbody>
                {monthlyRows.map((row) => {
                  const isActive = selectedMonth === row.monthKey;
                  const ratio =
                    maxMonthlySpent > 0 ? Math.max(0, Math.min(1, row.spent / maxMonthlySpent)) : 0;
                  return (
                    <tr
                      key={row.monthKey}
                      className={`border-b border-[#e4e7ec] last:border-b-0 ${
                        isActive ? "bg-[#f0fdfa] hover:bg-[#e6faf6]" : "hover:bg-[#f9fafb]"
                      }`}
                    >
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => selectMonth(row.monthKey)}
                          title={`Filter dashboard to ${row.label}`}
                          className="px-2 py-1 -mx-2 -my-1 rounded-[6px] font-semibold text-[#111827] hover:bg-[#f0fdfa] hover:text-[#0f766e] cursor-pointer whitespace-nowrap"
                        >
                          {row.label}
                        </button>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#475467]">
                        {row.count}
                      </td>
                      <td className="py-2 px-2.5 min-w-[120px]">
                        <div className="h-2 rounded-full bg-[#f2f4f7] overflow-hidden">
                          <div
                            className={`h-full w-full rounded-full origin-left transition-transform duration-200 ease-out ${
                              isActive ? "bg-[#0f766e]" : "bg-[#2563eb]"
                            }`}
                            style={{ transform: `scaleX(${ratio})` }}
                          />
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {formatCurrency(row.spent)}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          row.income !== null ? "text-[#111827]" : "text-[#667085]"
                        }`}
                      >
                        {row.income !== null ? formatCurrency(row.income) : "—"}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          row.savings === null
                            ? "text-[#667085]"
                            : row.savings >= 0
                            ? "text-[#067647]"
                            : "text-[#b42318]"
                        }`}
                      >
                        {row.savings !== null ? formatCurrency(row.savings) : "—"}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          row.savedPct === null
                            ? "text-[#667085]"
                            : row.savedPct >= 0
                            ? "text-[#067647]"
                            : "text-[#b42318]"
                        }`}
                      >
                        {row.savedPct !== null ? `${row.savedPct.toFixed(1)}%` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] gap-6 items-stretch">
          <article
            aria-labelledby="add-expense-heading"
            className="bg-white border border-[#e4e7ec] rounded-[10px] p-6 flex flex-col gap-5"
          >
            <div>
              <h1
                id="add-expense-heading"
                className="text-[17px] font-semibold tracking-[-0.015em] text-[#111827]"
              >
                Add expense
              </h1>
              <p className="mt-0.5 text-[13px] text-[#667085]">
                Record a new entry with amount, date, and category.
              </p>
            </div>

            <form onSubmit={handleAddExpense} className="flex flex-col gap-4" noValidate>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="expense-amount" className="text-[12px] font-semibold text-[#475467]">
                  Amount (₹)
                </label>
                <input
                  ref={amountInputRef}
                  type="number"
                  id="expense-amount"
                  step="0.01"
                  min="0.01"
                  max="1000000000"
                  placeholder="0.00"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="h-10 px-3 rounded-[6px] border border-[#d0d5dd] bg-white font-mono tabular-nums text-[14px] text-[#111827] hover:border-[#98a2b3] focus-visible:outline-none focus-visible:border-[#0f766e] focus-visible:ring-3 focus-visible:ring-[#0f766e]/15"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="expense-date" className="text-[12px] font-semibold text-[#475467]">
                    Date
                  </label>
                  <input
                    type="date"
                    id="expense-date"
                    value={dateInput}
                    onChange={(e) => setDateInput(e.target.value)}
                    className="h-10 px-3 rounded-[6px] border border-[#d0d5dd] bg-white text-[14px] text-[#111827] hover:border-[#98a2b3] focus-visible:outline-none focus-visible:border-[#0f766e] focus-visible:ring-3 focus-visible:ring-[#0f766e]/15"
                    required
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="expense-category"
                    className="text-[12px] font-semibold text-[#475467]"
                  >
                    Category
                  </label>
                  <select
                    id="expense-category"
                    value={categoryInput}
                    onChange={(e) => setCategoryInput(e.target.value as Category)}
                    className="h-10 px-3 rounded-[6px] border border-[#d0d5dd] bg-white text-[14px] text-[#111827] hover:border-[#98a2b3] focus-visible:outline-none focus-visible:border-[#0f766e] focus-visible:ring-3 focus-visible:ring-[#0f766e]/15"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="expense-note" className="text-[12px] font-semibold text-[#475467]">
                  Note (optional)
                </label>
                <input
                  type="text"
                  id="expense-note"
                  maxLength={240}
                  placeholder="e.g. Campus lunch or bus fare"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  className="h-10 px-3 rounded-[6px] border border-[#d0d5dd] bg-white text-[14px] text-[#111827] hover:border-[#98a2b3] focus-visible:outline-none focus-visible:border-[#0f766e] focus-visible:ring-3 focus-visible:ring-[#0f766e]/15"
                />
              </div>

              <button
                type="submit"
                className="w-full h-10 px-4 rounded-[6px] bg-[#0f766e] hover:bg-[#0d645e] text-white text-[13px] font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f766e] cursor-pointer"
              >
                Save expense
              </button>

              {formFeedback && (
                <p
                  role="status"
                  aria-live="polite"
                  className={`text-[13px] font-medium px-3 py-2 rounded-[6px] ${
                    formFeedback.type === "success"
                      ? "bg-[#ecfdf3] text-[#067647]"
                      : "bg-[#fef3f2] text-[#b42318]"
                  }`}
                >
                  {formFeedback.message}
                </p>
              )}
            </form>
          </article>

          <article
            id="categories"
            aria-labelledby="categories-heading"
            className="bg-white border border-[#e4e7ec] rounded-[10px] p-6 flex flex-col gap-5"
          >
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <h2
                  id="categories-heading"
                  className="text-[17px] font-semibold tracking-[-0.015em] text-[#111827]"
                >
                  Category-wise totals
                </h2>
                <p className="mt-0.5 text-[13px] text-[#667085]">
                  Distribution across the active date range.
                </p>
              </div>
              {grandTotal > 0 && sortedCategories[0]?.total > 0 && (
                <span className="text-[12px] text-[#667085] whitespace-nowrap shrink-0">
                  Highest: {sortedCategories[0].category}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-3" aria-label="Category spending bar chart">
              {sortedCategories.map(({ category, total }) => {
                const ratio = maxCategoryTotal > 0 ? Math.min(1, total / maxCategoryTotal) : 0;
                return (
                  <div
                    key={category}
                    className="grid grid-cols-[84px_minmax(0,1fr)_98px] items-center gap-3"
                  >
                    <span className="text-[13px] font-medium text-[#475467] truncate">
                      {category}
                    </span>
                    <div className="h-2.5 rounded-full bg-[#f2f4f7] overflow-hidden">
                      <div
                        className={`h-full w-full rounded-full origin-left transition-transform duration-200 ease-out ${CATEGORY_BAR_CLASS[category]}`}
                        style={{ transform: `scaleX(${ratio})` }}
                      />
                    </div>
                    <span className="text-[13px] font-mono tabular-nums text-right text-[#111827]">
                      {formatCurrency(total)}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[#e4e7ec] overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#e4e7ec] text-[12px] font-semibold text-[#667085]">
                    <th scope="col" className="py-2 px-2.5">
                      Category
                    </th>
                    <th scope="col" className="py-2 px-2.5 text-right">
                      Share
                    </th>
                    <th scope="col" className="py-2 px-2.5 text-right">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedCategories.map(({ category }) => {
                    const total = categoryTotals[category] ?? 0;
                    const share = grandTotal > 0 ? (total / grandTotal) * 100 : 0;
                    return (
                      <tr
                        key={category}
                        className="border-b border-[#e4e7ec] last:border-b-0 hover:bg-[#f9fafb]"
                      >
                        <td className="py-2 px-2.5 text-[#111827] whitespace-nowrap">
                          <span
                            className={`inline-block w-2 h-2 rounded-[2px] mr-2 align-middle ${CATEGORY_BAR_CLASS[category]}`}
                            aria-hidden="true"
                          />
                          {category}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#475467]">
                          {share.toFixed(1)}%
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#111827]">
                          {formatCurrency(total)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>
        </section>

        <section
          id="ledger"
          aria-labelledby="ledger-heading"
          className="bg-white border border-[#e4e7ec] rounded-[10px] p-6 flex flex-col gap-5"
        >
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <h2
                id="ledger-heading"
                className="text-[17px] font-semibold tracking-[-0.015em] text-[#111827]"
              >
                Expense list
              </h2>
              <p className="mt-0.5 text-[13px] text-[#667085]">Sorted by newest date first.</p>
            </div>
            <span className="text-[12px] font-mono tabular-nums text-[#667085] whitespace-nowrap shrink-0">
              {filteredExpenses.length} {filteredExpenses.length === 1 ? "entry" : "entries"}
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] text-[12px] font-semibold text-[#667085]">
                  <th scope="col" className="py-2.5 px-3 w-[130px] whitespace-nowrap">
                    Date
                  </th>
                  <th scope="col" className="py-2.5 px-3 w-[130px] whitespace-nowrap">
                    Category
                  </th>
                  <th scope="col" className="py-2.5 px-3">
                    Note
                  </th>
                  <th scope="col" className="py-2.5 px-3 w-[130px] text-right whitespace-nowrap">
                    Amount
                  </th>
                  <th scope="col" className="py-2.5 px-3 w-[150px] text-right whitespace-nowrap">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredExpenses.map((expense) => (
                  <tr
                    key={expense.expense_id}
                    className="border-b border-[#e4e7ec] last:border-b-0 hover:bg-[#f9fafb]"
                  >
                    <td className="py-3 px-3 font-mono tabular-nums text-[13px] text-[#111827] whitespace-nowrap">
                      {expense.date}
                    </td>
                    <td className="py-3 px-3 text-[#111827] whitespace-nowrap">
                      <span
                        className={`inline-block w-2 h-2 rounded-[2px] mr-2 align-middle ${CATEGORY_BAR_CLASS[expense.category]}`}
                        aria-hidden="true"
                      />
                      {expense.category}
                    </td>
                    <td
                      className={`py-3 px-3 max-w-[440px] ${
                        expense.note ? "text-[#475467]" : "text-[#98a2b3]"
                      }`}
                    >
                      {expense.note || "—"}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                      {formatCurrency(expense.amount)}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      {pendingDeleteId === expense.expense_id ? (
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(expense.expense_id)}
                            className="px-2.5 py-1.5 rounded-[6px] bg-[#b42318] hover:bg-[#912018] text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(null)}
                            className="px-2 py-1.5 rounded-[6px] text-[12px] font-medium text-[#475467] hover:bg-[#f2f4f7] hover:text-[#111827] cursor-pointer whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(expense.expense_id)}
                          className="px-2 py-1.5 rounded-[6px] text-[12px] font-semibold text-[#667085] hover:text-[#b42318] hover:bg-[#fef3f2] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filteredExpenses.length === 0 && (
            <div className="py-9 px-4 text-center flex flex-col items-center gap-2">
              <p className="text-[15px] font-semibold text-[#111827]">
                {hasActiveFilter ? "No expenses in this date range" : "No expenses recorded yet"}
              </p>
              <p className="text-[13px] text-[#667085] max-w-[360px] mb-2">
                {hasActiveFilter
                  ? "Adjust your start or end dates, or reset the filter to view all entries."
                  : "Add your first expense above, or restore the sample student entries."}
              </p>
              <div className="flex items-center gap-2">
                {hasActiveFilter ? (
                  <button
                    type="button"
                    onClick={handleResetFilter}
                    className="h-10 px-4 rounded-[6px] border border-[#d0d5dd] bg-white hover:bg-[#f2f4f7] text-[13px] font-semibold text-[#111827] cursor-pointer"
                  >
                    Reset filter
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={focusAddForm}
                      className="h-10 px-4 rounded-[6px] border border-[#d0d5dd] bg-white hover:bg-[#f2f4f7] text-[13px] font-semibold text-[#111827] cursor-pointer"
                    >
                      Add first expense
                    </button>
                    <button
                      type="button"
                      onClick={handleRestoreSamples}
                      className="h-10 px-4 rounded-[6px] bg-transparent hover:bg-[#f2f4f7] text-[13px] font-semibold text-[#475467] cursor-pointer"
                    >
                      Restore sample data
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      <footer className="bg-white border-t border-[#e4e7ec]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 min-h-[52px] py-3 flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px] text-[#667085]">
          <span>Personal Expense Tracker</span>
          <span>Local preview · Run uvicorn main:app --reload for Amazon DynamoDB</span>
        </div>
      </footer>
    </div>
  );
}
