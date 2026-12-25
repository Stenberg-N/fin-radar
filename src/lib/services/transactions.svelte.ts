import { writable } from "svelte/store";
import { invoke } from "@tauri-apps/api/core";
import { SvelteSet } from "svelte/reactivity";

import type { Transaction } from "../types";
import { type Language, i18n } from "../i18n/i18n.svelte";
import { waitForUser } from "./user";
import { sendAlert } from "../classes/alertStore.svelte";
import { toYearMonth } from "../utils/helpers.svelte";

export const transactionCategoryTags = [
  "rent", "taxes", "groceries", "utilities", "transportation", "travel", "entertainment", "healthcare", "insurance", "subscription", "education", "other",
  "salary", "freelance", "investments"
];

export const abbrevs: Record<Language, string[]> = {
  fi: ["K", "M", "mrd.", "bilj."],
  en: ["K", "M", "B", "T"],
};
export const abbreviateSum = (num: number) => {
  const amount = Math.round(num);
  const len = amount.toString().length;
  if (len < 4) return amount;

  const i = Math.min(Math.floor((len - 4) / 3), abbrevs[i18n.lang].length - 1);
  return (amount / 10 ** (3 * (i + 1))).toFixed(2) + abbrevs[i18n.lang][i];
};

export const transactions = writable<Transaction[]>([]);

export const getTransactions = async (yearMonth: string): Promise<{ success: boolean }> => {
  try {
    const result = await invoke<Transaction[]>('get_transactions', { yearMonth: yearMonth });
    transactions.set(result);

    return { success: true };
  } catch {
    return { success: false };
  }
};

export const getTransactionsByYear = async (year: string): Promise<{ success: boolean, data: Transaction[] }> => {
  if (year.length !== 4) return { success: false, data: [] };

  try {
    const result = await invoke<Transaction[]>('get_year_transactions', { year: year });

    return { success: true, data: result };
  } catch {
    return { success: false, data: [] };
  }
};

export const addTransaction = async (
  form: {
    category: string,
    date: string,
    description: string,
    amount: string | null,
    categoryType: string,
  }
): Promise<{ success: boolean }> => {
  switch (true) {
    case !form.category: {
      sendAlert({
        message: "alert.add-transaction.no-category",
        isTimer: true,
        buttons: false
      });
      return { success: false };
    }
    case !form.date || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(form.date): {
      sendAlert({
        message: "alert.invalid-date",
        isTimer: true,
        buttons: false
      });
      return { success: false };
    }
    case !form.description: {
      sendAlert({
        message: "alert.add-transaction.invalid-description",
        isTimer: true,
        buttons: false
      });
      return { success: false };
    }
    case !form.amount || Number(form.amount) <= 0 || isNaN(Number(form.amount)): {
      sendAlert({
        message: "alert.add-transaction.invalid-amount",
        isTimer: true,
        buttons: false
      });
      return { success: false };
    }
  }

  try {
    const newTransaction = await invoke<Transaction>('add_transaction', {
      category: form.category,
      date: form.date,
      description: form.description,
      amount: Number(form.amount),
      type: form.categoryType,
    });
    transactions.update((transactions) => [ newTransaction, ...transactions ]);

    const now = toYearMonth(new Date());
    const txDate = form.date.slice(0, -3);
    if (now !== txDate) getTransactions(now);

    await ensureTransactionsFeedInitialized();

    const nowYearMonth = ((d: Date) => `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}`)(new Date());
    const lastYearMonth = ((d: Date) => d.getMonth() === 0 ? `${String(d.getFullYear() - 1)}-12` : `${String(d.getFullYear())}-${String(d.getMonth()).padStart(2, '0')}`)(new Date());
    const newTransactionDateYearMonth = (() => {
      const dateParts = newTransaction.date.split("-");
      return `${dateParts[0]}-${dateParts[1]}`;
    })();

    if (nowYearMonth === newTransactionDateYearMonth) {
      const currentSum = thisMonthMap.get(newTransaction.category) || 0;
      thisMonthMap.set(newTransaction.category, currentSum + newTransaction.amount);
      recomputeMonthDifferencesMap();
    } else if (lastYearMonth === newTransactionDateYearMonth) {
      const currentSum = lastMonthMap.get(newTransaction.category) || 0;
      lastMonthMap.set(newTransaction.category, currentSum + newTransaction.amount);
      recomputeMonthDifferencesMap();
    }

    sendAlert({ message: "alert.add-transaction.success", isTimer: true, buttons: false });
    return { success: true };
  } catch {
    sendAlert({ message: "alert.add-transaction.fail", isTimer: true, buttons: false });
    return { success: false };
  }
};

export const deleteTransaction = async (ids: SvelteSet<number>, yearMonth: string): Promise<{ success: boolean, deleted: number }> => {
  if (ids.size <= 0) {
    sendAlert({ message: "alert.transactions-table.delete.no-transactions-selected", isTimer: true, buttons: false });
    return { success: false, deleted: 0 };
  }

  try {
    const result = await invoke<Transaction[]>('delete_transaction', { ids: Array.from(ids), yearMonth: yearMonth });
    const deletedIds = result.map(t => t.id);
    transactions.update((transactions) => [ ...transactions.filter(t => !deletedIds.includes(t.id)) ]);

    const nowYearMonth = toYearMonth(new Date());
    const lastYearMonth = ((d: Date) => d.getMonth() === 0 ? `${String(d.getFullYear() - 1)}-12` : `${String(d.getFullYear())}-${String(d.getMonth()).padStart(2, '0')}`)(new Date());

    for (const t of result) {
      let deletedAmount = 0;
      const date = t.date.slice(0, 7);

      if (nowYearMonth === date) {
        const currentSum = thisMonthMap.get(t.category) ?? 0;
        thisMonthMap.set(t.category, currentSum - t.amount);
        deletedAmount++;
      } else if (lastYearMonth === date) {
        const currentSum = lastMonthMap.get(t.category) ?? 0;
        lastMonthMap.set(t.category, currentSum - t.amount);
        deletedAmount++;
      }

      if (deletedAmount > 0) recomputeMonthDifferencesMap();
    }
    
    sendAlert({ message: "alert.transactions-table.delete.success", isTimer: true, buttons: false, additionalText: String(deletedIds.length) });
    return { success: true, deleted: deletedIds.length };
  } catch {
    sendAlert({ message: "alert.transactions-table.delete.fail", isTimer: true, buttons: false });
    return { success: false, deleted: 0 };
  }
};

export const updateTransaction = async (transactionArray: Transaction[], yearMonth: string): Promise<{ success: boolean, amount: number }> => {
  try {
    await invoke<Transaction[]>('update_transaction', { transactions: transactionArray, yearMonth: yearMonth });
    const ids = transactionArray.map(t => t.id);
    transactions.update((transactions) => [ ...$state.snapshot(transactionArray), ...transactions.filter(t => !ids.includes(t.id)) ]);
    initTransactionsFeed();

    sendAlert({ message: "alert.transactions-table.update.success", isTimer: true, buttons: false, additionalText: String(transactionArray.length) });
    return { success: true, amount: transactionArray.length };
  } catch {
    sendAlert({ message: "alert.transactions-table.update.fail", isTimer: true, buttons: false });
    return { success: false, amount: 0 };
  }
};

export const clearTransactions = (): void => {
  transactions.set([]);
  thisMonthMap = lastMonthMap = new Map();
  monthDifferencesMap.set(new Map());
};

// TRANSACTIONS FEED

const computeThisMonthMap = (transactionsFeedArray: Transaction[], now: Date): Map<string, number> => {
  let map = new Map<string, number>();

  transactionsFeedArray.filter(t => t.date.split("-")[1] === String(now.getMonth() + 1).padStart(2, '0')).forEach(t => {
    const currentSum = map.get(t.category) || 0;
    map.set(t.category, currentSum + t.amount);
  });

  return map;
};

const computeLastMonthMap = (transactionsFeedArray: Transaction[], now: Date): Map<string, number> => {
  let map = new Map<string, number>();

  transactionsFeedArray.filter(t => t.date.split("-")[1] === String(now.getMonth()).padStart(2, '0')).forEach(t => {
    const currentSum = map.get(t.category) || 0;
    map.set(t.category, currentSum + t.amount);
  });

  return map;
};

const computeMonthDifferencesMap = (): Map<string, number> => {
  let map = new Map<string, number>();

  thisMonthMap.entries().forEach(latestTransaction => {
    lastMonthMap.entries().forEach(lastMonthTransaction => {
      if (latestTransaction[0] === lastMonthTransaction[0]) {
        const transactionDifference = ((latestTransaction[1] - lastMonthTransaction[1]) / lastMonthTransaction[1]) * 100;
        map.set(latestTransaction[0], Number(transactionDifference.toFixed(2)));
      }
    });
    if (!map.has(latestTransaction[0])) map.set(latestTransaction[0].concat("-new"), latestTransaction[1]);
  });

  return map;
};

const recomputeMonthDifferencesMap = (): void => {
  monthDifferencesMap.set(computeMonthDifferencesMap());
};

export let thisMonthMap: Map<string, number>;
export let lastMonthMap: Map<string, number>;
export const monthDifferencesMap = writable<Map<string, number>>(new Map());

let readyResolve: () => void;
const readyPromise = new Promise<void>((resolve) => {
  readyResolve = resolve;
});

export const initTransactionsFeed = async (): Promise<void> => {
  await waitForUser();

  const now = new Date();
  const result = await getTransactionsByYear(String(now.getFullYear()));
  const transactionsFeedArray = result.success ? result.data : [];

  thisMonthMap = computeThisMonthMap(transactionsFeedArray, now);
  lastMonthMap = computeLastMonthMap(transactionsFeedArray, now);
  recomputeMonthDifferencesMap();

  readyResolve();
};

export const ensureTransactionsFeedInitialized = (): Promise<void> => {
  return readyPromise;
};