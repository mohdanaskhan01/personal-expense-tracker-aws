(() => {
  "use strict";

  const CATEGORIES = ["Food", "Travel", "Utilities", "Shopping", "Education", "Other"];
  const MAX_AMOUNT = 1_000_000_000;
  const BUDGET_STORAGE_KEY = "personal_expense_tracker_monthly_budgets_v1";

  const CATEGORY_COLORS = {
    Food: "#0f766e",
    Travel: "#2563eb",
    Utilities: "#d97706",
    Shopping: "#7c3aed",
    Education: "#0891b2",
    Other: "#64748b",
  };

  function loadMonthlyBudgets() {
    try {
      const raw = window.localStorage.getItem(BUDGET_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      const clean = {};
      for (const [key, val] of Object.entries(parsed)) {
        if (/^\d{4}-\d{2}$/.test(key) && typeof val === "number" && Number.isFinite(val) && val > 0 && val <= MAX_AMOUNT) {
          clean[key] = roundCents(val);
        }
      }
      return clean;
    } catch (_err) {
      return {};
    }
  }

  function saveMonthlyBudgets(budgets) {
    try {
      window.localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify(budgets));
    } catch (_err) {
      // Ignore storage quota errors in restricted browser contexts.
    }
  }

  function getCurrentMonthKey() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
  }

  function getMonthRange(monthKey) {
    const [yearStr, monthStr] = monthKey.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const lastDay = new Date(year, month, 0).getDate();
    return {
      start: `${yearStr}-${monthStr}-01`,
      end: `${yearStr}-${monthStr}-${String(lastDay).padStart(2, "0")}`,
    };
  }

  function shiftMonthKey(monthKey, delta) {
    const [yearStr, monthStr] = monthKey.split("-");
    const total = Number(yearStr) * 12 + (Number(monthStr) - 1) + delta;
    const nextYear = Math.floor(total / 12);
    const nextMonth = (total % 12) + 1;
    return `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}`;
  }

  function detectFullMonth(startDate, endDate) {
    if (!startDate || !endDate) return "";
    if (!/^\d{4}-\d{2}-01$/.test(startDate)) return "";
    const monthKey = startDate.slice(0, 7);
    const range = getMonthRange(monthKey);
    return endDate === range.end ? monthKey : "";
  }

  const monthLabelFormatter = new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
  });

  function formatMonthLabel(monthKey) {
    if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
    const [yearStr, monthStr] = monthKey.split("-");
    return monthLabelFormatter.format(new Date(Number(yearStr), Number(monthStr) - 1, 1));
  }

  const state = {
    expenses: [],
    allExpenses: [],
    categoryTotals: {},
    grandTotal: 0,
    startDate: "",
    endDate: "",
    selectedMonth: "",
    savingsMonth: getCurrentMonthKey(),
    monthlyBudgets: {},
    loading: false,
    pendingDeleteId: null,
    deletingId: null,
    fetchSeq: 0,
  };

  const els = {
    focusAddBtn: document.getElementById("focus-add-btn"),
    globalError: document.getElementById("global-error"),
    globalErrorText: document.getElementById("global-error-text"),
    dismissErrorBtn: document.getElementById("dismiss-error-btn"),
    grandTotal: document.getElementById("grand-total"),
    summaryMeta: document.getElementById("summary-meta"),
    prevMonthBtn: document.getElementById("prev-month-btn"),
    monthPicker: document.getElementById("month-picker"),
    nextMonthBtn: document.getElementById("next-month-btn"),
    allMonthsBtn: document.getElementById("all-months-btn"),
    filterForm: document.getElementById("filter-form"),
    filterStart: document.getElementById("filter-start"),
    filterEnd: document.getElementById("filter-end"),
    applyFilterBtn: document.getElementById("apply-filter-btn"),
    resetFilterBtn: document.getElementById("reset-filter-btn"),
    savingsActiveMonth: document.getElementById("savings-active-month"),
    budgetForm: document.getElementById("budget-form"),
    monthlyIncomeLabel: document.getElementById("monthly-income-label"),
    monthlyIncomeInput: document.getElementById("monthly-income-input"),
    saveBudgetBtn: document.getElementById("save-budget-btn"),
    clearBudgetBtn: document.getElementById("clear-budget-btn"),
    budgetFeedback: document.getElementById("budget-feedback"),
    savingsIncomeValue: document.getElementById("savings-income-value"),
    savingsSpentValue: document.getElementById("savings-spent-value"),
    savingsNetValue: document.getElementById("savings-net-value"),
    savingsRateMeta: document.getElementById("savings-rate-meta"),
    savingsProgressWrap: document.getElementById("savings-progress-wrap"),
    savingsProgressLabel: document.getElementById("savings-progress-label"),
    savingsProgressPct: document.getElementById("savings-progress-pct"),
    savingsProgressFill: document.getElementById("savings-progress-fill"),
    monthlyTableBody: document.getElementById("monthly-table-body"),
    expenseForm: document.getElementById("expense-form"),
    amountInput: document.getElementById("expense-amount"),
    dateInput: document.getElementById("expense-date"),
    categorySelect: document.getElementById("expense-category"),
    noteInput: document.getElementById("expense-note"),
    submitExpenseBtn: document.getElementById("submit-expense-btn"),
    formFeedback: document.getElementById("form-feedback"),
    topCategoryMeta: document.getElementById("top-category-meta"),
    categoryBars: document.getElementById("category-bars"),
    categoryTableBody: document.getElementById("category-table-body"),
    ledgerCountMeta: document.getElementById("ledger-count-meta"),
    expenseTableBody: document.getElementById("expense-table-body"),
    emptyState: document.getElementById("empty-state"),
    emptyStateTitle: document.getElementById("empty-state-title"),
    emptyStateDesc: document.getElementById("empty-state-desc"),
    emptyActionBtn: document.getElementById("empty-action-btn"),
  };

  const currencyFormatter = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  function formatCurrency(value) {
    const num = Number(value);
    return currencyFormatter.format(Number.isFinite(num) ? num : 0);
  }

  function roundCents(value) {
    return Math.round((value + Number.EPSILON * Math.max(1, Math.abs(value))) * 100) / 100;
  }

  function focusAddForm() {
    els.amountInput.scrollIntoView({ behavior: "smooth", block: "center" });
    els.amountInput.focus();
  }

  function isOutsideActiveFilter(dateValue) {
    if (state.startDate && dateValue < state.startDate) return true;
    if (state.endDate && dateValue > state.endDate) return true;
    return false;
  }

  function getTodayIso() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function showGlobalError(message) {
    els.globalErrorText.textContent = message;
    els.globalError.hidden = false;
  }

  function hideGlobalError() {
    els.globalError.hidden = true;
    els.globalErrorText.textContent = "";
  }

  function showFormFeedback(message, type) {
    els.formFeedback.textContent = message;
    els.formFeedback.className = `form-feedback ${type === "error" ? "is-error" : "is-success"}`;
    els.formFeedback.hidden = false;
  }

  function hideFormFeedback() {
    els.formFeedback.hidden = true;
    els.formFeedback.textContent = "";
  }

  function showBudgetFeedback(message, type) {
    els.budgetFeedback.textContent = message;
    els.budgetFeedback.className = `form-feedback ${type === "error" ? "is-error" : "is-success"}`;
    els.budgetFeedback.hidden = false;
  }

  function hideBudgetFeedback() {
    els.budgetFeedback.hidden = true;
    els.budgetFeedback.textContent = "";
  }

  async function extractErrorMessage(response, fallback) {
    try {
      const data = await response.json();
      if (typeof data.detail === "string") {
        return data.detail;
      }
      if (Array.isArray(data.detail) && data.detail.length > 0) {
        const first = data.detail[0];
        if (first && typeof first.msg === "string") {
          return first.msg.replace(/^Value error,\s*/i, "");
        }
      }
    } catch (_err) {
      // Fall back to generic message when body is not JSON.
    }
    return fallback;
  }

  function buildFilterDescription() {
    if (state.selectedMonth) {
      return formatMonthLabel(state.selectedMonth);
    }
    if (state.startDate && state.endDate) {
      return `${state.startDate} to ${state.endDate}`;
    }
    if (state.startDate) {
      return `From ${state.startDate}`;
    }
    if (state.endDate) {
      return `Through ${state.endDate}`;
    }
    return "All dates";
  }

  function renderSummary() {
    const count = state.expenses.length;
    els.grandTotal.textContent = formatCurrency(state.grandTotal);
    const label = count === 1 ? "1 expense" : `${count} expenses`;
    els.summaryMeta.textContent = `${label} · ${buildFilterDescription()}`;
    els.ledgerCountMeta.textContent = count === 1 ? "1 entry" : `${count} entries`;
    els.monthPicker.value = state.selectedMonth;
  }

  function buildMonthlyRows() {
    const buckets = new Map();

    const ensureBucket = (monthKey) => {
      if (!buckets.has(monthKey)) {
        buckets.set(monthKey, { monthKey, spentCents: 0, count: 0 });
      }
      return buckets.get(monthKey);
    };

    ensureBucket(getCurrentMonthKey());
    ensureBucket(state.savingsMonth);
    for (const monthKey of Object.keys(state.monthlyBudgets)) {
      ensureBucket(monthKey);
    }

    for (const expense of state.allExpenses) {
      if (typeof expense.date !== "string" || expense.date.length < 7) continue;
      const monthKey = expense.date.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(monthKey)) continue;
      const bucket = ensureBucket(monthKey);
      bucket.spentCents += Math.round(Number(expense.amount || 0) * 100);
      bucket.count += 1;
    }

    return [...buckets.values()]
      .map((bucket) => {
        const spent = bucket.spentCents / 100;
        const income = state.monthlyBudgets[bucket.monthKey] ?? null;
        const hasIncome = income !== null && Number.isFinite(income) && income > 0;
        const incomeCents = hasIncome ? Math.round(income * 100) : 0;
        const savings = hasIncome ? (incomeCents - bucket.spentCents) / 100 : null;
        const savedPct = hasIncome ? ((incomeCents - bucket.spentCents) / incomeCents) * 100 : null;
        return {
          monthKey: bucket.monthKey,
          label: formatMonthLabel(bucket.monthKey),
          count: bucket.count,
          spent,
          income: hasIncome ? income : null,
          savings,
          savedPct,
        };
      })
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }

  function renderMonthlySavings() {
    const activeMonth = state.savingsMonth;
    const activeLabel = formatMonthLabel(activeMonth);
    const rows = buildMonthlyRows();
    const activeRow = rows.find((r) => r.monthKey === activeMonth) || {
      monthKey: activeMonth,
      label: activeLabel,
      count: 0,
      spent: 0,
      income: null,
      savings: null,
      savedPct: null,
    };

    els.savingsActiveMonth.textContent = activeLabel;
    els.monthlyIncomeLabel.textContent = `Income / budget for ${activeLabel} (₹)`;

    if (document.activeElement !== els.monthlyIncomeInput) {
      els.monthlyIncomeInput.value = activeRow.income !== null ? activeRow.income.toFixed(2) : "";
    }

    els.savingsSpentValue.textContent = formatCurrency(activeRow.spent);

    if (activeRow.income !== null) {
      els.savingsIncomeValue.textContent = formatCurrency(activeRow.income);
      els.savingsIncomeValue.className = "kpi-value tabular";

      const isPositive = activeRow.savings >= 0;
      els.savingsNetValue.textContent = formatCurrency(activeRow.savings);
      els.savingsNetValue.className = `kpi-value tabular ${isPositive ? "text-positive" : "text-negative"}`;
      els.savingsRateMeta.textContent = isPositive
        ? `${activeRow.savedPct.toFixed(1)}% saved`
        : `Over budget by ${formatCurrency(Math.abs(activeRow.savings))}`;
      els.savingsRateMeta.className = `kpi-meta ${isPositive ? "text-positive" : "text-negative"}`;

      const usageRatio = activeRow.income > 0 ? activeRow.spent / activeRow.income : 0;
      const clampedRatio = Math.max(0, Math.min(1, usageRatio));
      els.savingsProgressLabel.textContent = `${activeLabel} budget usage`;
      els.savingsProgressPct.textContent = `${(usageRatio * 100).toFixed(1)}%`;
      els.savingsProgressFill.style.transform = `scaleX(${clampedRatio})`;
      els.savingsProgressFill.style.backgroundColor =
        usageRatio > 1 ? "#b42318" : usageRatio >= 0.8 ? "#d97706" : "#0f766e";
      els.savingsProgressWrap.hidden = false;
    } else {
      els.savingsIncomeValue.textContent = "Not set";
      els.savingsIncomeValue.className = "kpi-value tabular text-muted";
      els.savingsNetValue.textContent = "—";
      els.savingsNetValue.className = "kpi-value tabular text-muted";
      els.savingsRateMeta.textContent = "Set income to track savings";
      els.savingsRateMeta.className = "kpi-meta";
      els.savingsProgressWrap.hidden = true;
    }

    const maxSpent = rows.reduce((max, r) => Math.max(max, r.spent), 0);
    els.monthlyTableBody.replaceChildren();

    for (const row of rows) {
      const tr = document.createElement("tr");
      if (state.selectedMonth === row.monthKey) {
        tr.className = "is-active-month";
      }

      const monthTd = document.createElement("td");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "month-select-btn";
      btn.textContent = row.label;
      btn.title = `Filter dashboard to ${row.label}`;
      btn.addEventListener("click", () => selectMonth(row.monthKey));
      monthTd.appendChild(btn);

      const countTd = document.createElement("td");
      countTd.className = "align-right tabular";
      countTd.textContent = String(row.count);

      const trendTd = document.createElement("td");
      const track = document.createElement("div");
      track.className = "bar-track bar-track-inline";
      const fill = document.createElement("div");
      fill.className = "bar-fill";
      fill.style.backgroundColor = state.selectedMonth === row.monthKey ? "#0f766e" : "#2563eb";
      fill.style.transform = `scaleX(${maxSpent > 0 ? Math.max(0, Math.min(1, row.spent / maxSpent)) : 0})`;
      track.appendChild(fill);
      trendTd.appendChild(track);

      const spentTd = document.createElement("td");
      spentTd.className = "align-right tabular";
      spentTd.textContent = formatCurrency(row.spent);

      const incomeTd = document.createElement("td");
      incomeTd.className = "align-right tabular";
      incomeTd.textContent = row.income !== null ? formatCurrency(row.income) : "—";
      if (row.income === null) incomeTd.classList.add("text-muted");

      const savingsTd = document.createElement("td");
      savingsTd.className = "align-right tabular";
      if (row.savings !== null) {
        savingsTd.textContent = formatCurrency(row.savings);
        savingsTd.classList.add(row.savings >= 0 ? "text-positive" : "text-negative");
      } else {
        savingsTd.textContent = "—";
        savingsTd.classList.add("text-muted");
      }

      const pctTd = document.createElement("td");
      pctTd.className = "align-right tabular";
      if (row.savedPct !== null) {
        pctTd.textContent = `${row.savedPct.toFixed(1)}%`;
        pctTd.classList.add(row.savedPct >= 0 ? "text-positive" : "text-negative");
      } else {
        pctTd.textContent = "—";
        pctTd.classList.add("text-muted");
      }

      tr.append(monthTd, countTd, trendTd, spentTd, incomeTd, savingsTd, pctTd);
      els.monthlyTableBody.appendChild(tr);
    }
  }

  function renderCategoryBreakdown() {
    const allCategories = [...CATEGORIES];
    for (const key of Object.keys(state.categoryTotals || {})) {
      if (!allCategories.includes(key)) {
        allCategories.push(key);
      }
    }

    const rows = allCategories
      .map((category) => ({
        category,
        total: Number(state.categoryTotals[category] || 0),
      }))
      .sort((a, b) => b.total - a.total);

    const maxTotal = rows.reduce((max, row) => Math.max(max, row.total), 0);
    const grandTotal = Number(state.grandTotal || 0);

    if (grandTotal > 0 && rows[0].total > 0) {
      els.topCategoryMeta.textContent = `Highest: ${rows[0].category}`;
    } else {
      els.topCategoryMeta.textContent = "";
    }

    els.categoryBars.replaceChildren();
    for (const row of rows) {
      const ratio = maxTotal > 0 ? Math.max(0, Math.min(1, row.total / maxTotal)) : 0;

      const rowEl = document.createElement("div");
      rowEl.className = "bar-row";

      const labelEl = document.createElement("span");
      labelEl.className = "bar-label";
      labelEl.textContent = row.category;

      const trackEl = document.createElement("div");
      trackEl.className = "bar-track";

      const fillEl = document.createElement("div");
      fillEl.className = "bar-fill";
      fillEl.style.backgroundColor = CATEGORY_COLORS[row.category] || CATEGORY_COLORS.Other;
      fillEl.style.transform = `scaleX(${ratio})`;
      trackEl.appendChild(fillEl);

      const amountEl = document.createElement("span");
      amountEl.className = "bar-amount tabular";
      amountEl.textContent = formatCurrency(row.total);

      rowEl.append(labelEl, trackEl, amountEl);
      els.categoryBars.appendChild(rowEl);
    }

    els.categoryTableBody.replaceChildren();
    for (const row of rows) {
      const tr = document.createElement("tr");

      const catTd = document.createElement("td");
      const swatch = document.createElement("span");
      swatch.className = "category-swatch";
      swatch.setAttribute("aria-hidden", "true");
      swatch.style.backgroundColor = CATEGORY_COLORS[row.category] || CATEGORY_COLORS.Other;
      catTd.appendChild(swatch);
      catTd.appendChild(document.createTextNode(row.category));

      const shareTd = document.createElement("td");
      shareTd.className = "align-right tabular";
      const share = grandTotal > 0 ? (row.total / grandTotal) * 100 : 0;
      shareTd.textContent = `${share.toFixed(1)}%`;

      const totalTd = document.createElement("td");
      totalTd.className = "align-right tabular";
      totalTd.textContent = formatCurrency(row.total);

      tr.append(catTd, shareTd, totalTd);
      els.categoryTableBody.appendChild(tr);
    }
  }

  function renderLoadingSkeleton() {
    els.emptyState.hidden = true;
    els.expenseTableBody.replaceChildren();
    for (let i = 0; i < 4; i += 1) {
      const tr = document.createElement("tr");
      for (let c = 0; c < 5; c += 1) {
        const td = document.createElement("td");
        const bar = document.createElement("div");
        bar.className = "skeleton-bar";
        bar.style.width = c === 2 ? "75%" : "60%";
        td.appendChild(bar);
        tr.appendChild(td);
      }
      els.expenseTableBody.appendChild(tr);
    }
  }

  function renderExpensesTable() {
    if (state.loading) {
      renderLoadingSkeleton();
      return;
    }

    els.expenseTableBody.replaceChildren();

    if (state.expenses.length === 0) {
      const hasFilter = Boolean(state.startDate || state.endDate);
      els.emptyStateTitle.textContent = hasFilter
        ? "No expenses in this date range"
        : "No expenses recorded yet";
      els.emptyStateDesc.textContent = hasFilter
        ? "Try adjusting your start or end dates, or reset the filter to view all entries."
        : "Add your first expense using the form above to populate your ledger and category breakdown.";
      els.emptyActionBtn.textContent = hasFilter ? "Reset filter" : "Add first expense";
      els.emptyState.hidden = false;
      return;
    }

    els.emptyState.hidden = true;

    for (const expense of state.expenses) {
      const tr = document.createElement("tr");

      const dateTd = document.createElement("td");
      dateTd.className = "tabular";
      dateTd.textContent = expense.date;

      const categoryTd = document.createElement("td");
      const swatch = document.createElement("span");
      swatch.className = "category-swatch";
      swatch.setAttribute("aria-hidden", "true");
      swatch.style.backgroundColor = CATEGORY_COLORS[expense.category] || CATEGORY_COLORS.Other;
      categoryTd.appendChild(swatch);
      categoryTd.appendChild(document.createTextNode(expense.category));

      const noteTd = document.createElement("td");
      if (expense.note && expense.note.trim().length > 0) {
        noteTd.className = "note-cell";
        noteTd.textContent = expense.note;
      } else {
        noteTd.className = "note-cell note-empty";
        noteTd.textContent = "—";
      }

      const amountTd = document.createElement("td");
      amountTd.className = "align-right tabular";
      amountTd.textContent = formatCurrency(expense.amount);

      const actionTd = document.createElement("td");
      actionTd.className = "align-right";
      const actionsWrap = document.createElement("div");
      actionsWrap.className = "row-actions";

      if (state.pendingDeleteId === expense.expense_id) {
        const confirmBtn = document.createElement("button");
        confirmBtn.type = "button";
        confirmBtn.className = "btn-confirm-danger";
        confirmBtn.textContent = state.deletingId === expense.expense_id ? "Deleting..." : "Confirm";
        confirmBtn.disabled = state.deletingId === expense.expense_id;
        confirmBtn.addEventListener("click", () => handleDeleteExpense(expense.expense_id));

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn-cancel-inline";
        cancelBtn.textContent = "Cancel";
        cancelBtn.disabled = state.deletingId === expense.expense_id;
        cancelBtn.addEventListener("click", () => {
          state.pendingDeleteId = null;
          renderExpensesTable();
        });

        actionsWrap.append(confirmBtn, cancelBtn);
      } else {
        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "btn-text-danger";
        deleteBtn.textContent = "Delete";
        deleteBtn.addEventListener("click", () => {
          state.pendingDeleteId = expense.expense_id;
          renderExpensesTable();
        });
        actionsWrap.appendChild(deleteBtn);
      }

      actionTd.appendChild(actionsWrap);
      tr.append(dateTd, categoryTd, noteTd, amountTd, actionTd);
      els.expenseTableBody.appendChild(tr);
    }
  }

  function renderAll() {
    renderSummary();
    renderMonthlySavings();
    renderCategoryBreakdown();
    renderExpensesTable();
  }

  async function fetchExpenses() {
    const requestId = ++state.fetchSeq;
    state.loading = true;
    hideGlobalError();
    renderExpensesTable();

    const params = new URLSearchParams();
    if (state.startDate) {
      params.set("start_date", state.startDate);
    }
    if (state.endDate) {
      params.set("end_date", state.endDate);
    }
    const queryString = params.toString();
    const url = queryString ? `/api/expenses?${queryString}` : "/api/expenses";

    try {
      const filteredPromise = fetch(url, { headers: { Accept: "application/json" } });
      const allPromise = queryString
        ? fetch("/api/expenses", { headers: { Accept: "application/json" } }).catch(() => null)
        : null;

      const response = await filteredPromise;
      if (requestId !== state.fetchSeq) {
        return;
      }

      if (!response.ok) {
        const msg = await extractErrorMessage(response, "Unable to load expenses from the server.");
        showGlobalError(msg);
        return;
      }

      const data = await response.json();
      if (requestId !== state.fetchSeq) {
        return;
      }

      const expenses = Array.isArray(data.expenses) ? data.expenses : [];
      state.expenses = expenses;
      state.categoryTotals = data.category_totals || {};
      state.grandTotal = Number(data.grand_total || 0);
      state.pendingDeleteId = null;

      if (allPromise) {
        const allResponse = await allPromise;
        if (requestId !== state.fetchSeq) {
          return;
        }
        if (allResponse && allResponse.ok) {
          const allData = await allResponse.json();
          state.allExpenses = Array.isArray(allData.expenses) ? allData.expenses : expenses;
        } else {
          state.allExpenses = expenses;
        }
      } else {
        state.allExpenses = expenses;
      }
    } catch (_err) {
      if (requestId !== state.fetchSeq) {
        return;
      }
      showGlobalError("Could not connect to the FastAPI backend. Ensure uvicorn is running.");
    } finally {
      if (requestId === state.fetchSeq) {
        state.loading = false;
        renderAll();
      }
    }
  }

  async function handleAddExpense(event) {
    event.preventDefault();
    hideFormFeedback();
    hideGlobalError();

    const rawAmount = els.amountInput.value.trim();
    const amount = Number(rawAmount);
    const roundedAmount = roundCents(amount);
    const dateValue = els.dateInput.value.trim();
    const category = els.categorySelect.value;
    const note = els.noteInput.value.trim();

    if (!rawAmount || !Number.isFinite(amount) || amount <= 0) {
      showFormFeedback("Enter a valid positive amount greater than ₹0.00.", "error");
      els.amountInput.focus();
      return;
    }

    if (roundedAmount <= 0) {
      showFormFeedback("Amount must be at least ₹0.01.", "error");
      els.amountInput.focus();
      return;
    }

    if (roundedAmount > MAX_AMOUNT) {
      showFormFeedback("Amount exceeds the maximum allowed limit.", "error");
      els.amountInput.focus();
      return;
    }

    if (!dateValue) {
      showFormFeedback("Choose a date for this expense.", "error");
      els.dateInput.focus();
      return;
    }

    els.submitExpenseBtn.disabled = true;
    els.submitExpenseBtn.textContent = "Saving...";

    try {
      const response = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          amount,
          date: dateValue,
          category,
          note,
        }),
      });

      if (!response.ok) {
        const msg = await extractErrorMessage(response, "Failed to save expense.");
        showFormFeedback(msg, "error");
        return;
      }

      const created = await response.json();
      const savedAmount = Number.isFinite(Number(created.amount)) ? Number(created.amount) : roundedAmount;
      const savedCategory = created.category || category;
      const outsideRangeNote = isOutsideActiveFilter(dateValue)
        ? " (outside the active date filter)"
        : "";

      els.amountInput.value = "";
      els.noteInput.value = "";
      els.dateInput.value = dateValue;
      showFormFeedback(
        `Saved ${formatCurrency(savedAmount)} under ${savedCategory}${outsideRangeNote}.`,
        "success"
      );
      await fetchExpenses();
    } catch (_err) {
      showFormFeedback("Network error while saving. Check that the backend is running.", "error");
    } finally {
      els.submitExpenseBtn.disabled = false;
      els.submitExpenseBtn.textContent = "Save expense";
    }
  }

  async function handleDeleteExpense(expenseId) {
    state.deletingId = expenseId;
    hideGlobalError();
    renderExpensesTable();

    try {
      const response = await fetch(`/api/expenses/${encodeURIComponent(expenseId)}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });

      if (!response.ok) {
        const msg = await extractErrorMessage(response, "Failed to delete expense.");
        showGlobalError(msg);
        return;
      }

      state.pendingDeleteId = null;
      await fetchExpenses();
    } catch (_err) {
      showGlobalError("Network error while deleting the expense.");
    } finally {
      state.deletingId = null;
      renderExpensesTable();
    }
  }

  function selectMonth(monthKey) {
    if (!/^\d{4}-\d{2}$/.test(monthKey)) return;
    hideBudgetFeedback();
    const range = getMonthRange(monthKey);
    state.selectedMonth = monthKey;
    state.savingsMonth = monthKey;
    state.startDate = range.start;
    state.endDate = range.end;
    els.monthPicker.value = monthKey;
    els.filterStart.value = range.start;
    els.filterEnd.value = range.end;
    els.dateInput.value =
      monthKey === getCurrentMonthKey() ? getTodayIso() : range.start;
    fetchExpenses();
  }

  function handleBudgetSubmit(event) {
    event.preventDefault();
    hideBudgetFeedback();

    const raw = els.monthlyIncomeInput.value.trim();
    const monthKey = state.savingsMonth;
    const label = formatMonthLabel(monthKey);

    if (!raw) {
      delete state.monthlyBudgets[monthKey];
      saveMonthlyBudgets(state.monthlyBudgets);
      renderMonthlySavings();
      showBudgetFeedback(`Cleared income / budget for ${label}.`, "success");
      return;
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      showBudgetFeedback("Enter a valid non-negative income or budget amount.", "error");
      els.monthlyIncomeInput.focus();
      return;
    }

    const rounded = roundCents(parsed);
    if (rounded > MAX_AMOUNT) {
      showBudgetFeedback("Amount exceeds the maximum allowed limit.", "error");
      els.monthlyIncomeInput.focus();
      return;
    }

    if (rounded === 0) {
      delete state.monthlyBudgets[monthKey];
      saveMonthlyBudgets(state.monthlyBudgets);
      els.monthlyIncomeInput.value = "";
      renderMonthlySavings();
      showBudgetFeedback(`Cleared income / budget for ${label}.`, "success");
      return;
    }

    state.monthlyBudgets[monthKey] = rounded;
    saveMonthlyBudgets(state.monthlyBudgets);
    els.monthlyIncomeInput.value = rounded.toFixed(2);
    renderMonthlySavings();
    showBudgetFeedback(`Saved ${formatCurrency(rounded)} budget for ${label}.`, "success");
  }

  function handleBudgetClear() {
    hideBudgetFeedback();
    const monthKey = state.savingsMonth;
    const label = formatMonthLabel(monthKey);
    delete state.monthlyBudgets[monthKey];
    saveMonthlyBudgets(state.monthlyBudgets);
    els.monthlyIncomeInput.value = "";
    renderMonthlySavings();
    showBudgetFeedback(`Cleared income / budget for ${label}.`, "success");
  }

  function handleFilterSubmit(event) {
    event.preventDefault();
    hideBudgetFeedback();
    const start = els.filterStart.value.trim();
    const end = els.filterEnd.value.trim();

    if (start && end && start > end) {
      showGlobalError("Start date cannot be later than end date.");
      return;
    }

    state.startDate = start;
    state.endDate = end;
    state.selectedMonth = detectFullMonth(start, end);
    if (state.selectedMonth) {
      state.savingsMonth = state.selectedMonth;
    } else if (start && /^\d{4}-\d{2}/.test(start)) {
      state.savingsMonth = start.slice(0, 7);
    }
    fetchExpenses();
  }

  function handleFilterReset() {
    hideBudgetFeedback();
    els.monthPicker.value = "";
    els.filterStart.value = "";
    els.filterEnd.value = "";
    state.selectedMonth = "";
    state.savingsMonth = getCurrentMonthKey();
    state.startDate = "";
    state.endDate = "";
    fetchExpenses();
  }

  function init() {
    state.monthlyBudgets = loadMonthlyBudgets();
    els.dateInput.value = getTodayIso();

    els.focusAddBtn.addEventListener("click", focusAddForm);

    els.prevMonthBtn.addEventListener("click", () => {
      const base = state.selectedMonth || state.savingsMonth || getCurrentMonthKey();
      selectMonth(shiftMonthKey(base, -1));
    });

    els.nextMonthBtn.addEventListener("click", () => {
      const base = state.selectedMonth || state.savingsMonth || getCurrentMonthKey();
      selectMonth(shiftMonthKey(base, 1));
    });

    els.monthPicker.addEventListener("change", () => {
      const value = els.monthPicker.value.trim();
      if (value) {
        selectMonth(value);
      } else {
        handleFilterReset();
      }
    });

    els.allMonthsBtn.addEventListener("click", handleFilterReset);
    els.budgetForm.addEventListener("submit", handleBudgetSubmit);
    els.clearBudgetBtn.addEventListener("click", handleBudgetClear);

    els.dismissErrorBtn.addEventListener("click", hideGlobalError);
    els.expenseForm.addEventListener("submit", handleAddExpense);
    els.filterForm.addEventListener("submit", handleFilterSubmit);
    els.resetFilterBtn.addEventListener("click", handleFilterReset);
    els.emptyActionBtn.addEventListener("click", () => {
      if (state.startDate || state.endDate) {
        handleFilterReset();
      } else {
        focusAddForm();
      }
    });

    renderAll();
    fetchExpenses();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
