import { getCurrencyDecimals } from '@/finance/currency';
import { parseMajorToMinorUnits } from '@/finance/money';
import { combineDateAndTimeToIso, formatLocalIsoDate } from '@/finance/periods';
import type { Account, Category, Transaction } from '@/types/finance';

export interface ParsedSmsTransaction {
  rawText: string;
  transactionType: 'income' | 'expense';
  amountMinor: number;
  feeMinor: number | null;
  currency: string;
  title: string;
  institutionCode: string | null;
  institutionName: string | null;
  referenceId: string | null;
  occurredAt: string;
  confidence: 'high' | 'medium';
}

interface ProviderPattern {
  code: string;
  name: string;
  accountType: 'bank' | 'mobile_money';
  regex: RegExp;
}

const PROVIDER_PATTERNS: readonly ProviderPattern[] = [
  { code: 'fidelity', name: 'Fidelity Bank', accountType: 'bank', regex: /\bfidelity(\s+bank)?\b/i },
  { code: 'mtn_momo', name: 'MTN MoMo', accountType: 'mobile_money', regex: /\b(mtn|momo|mobile\s*money)\b/i },
  { code: 'telecel_cash', name: 'Telecel Cash', accountType: 'mobile_money', regex: /\b(telecel\s*cash|telecel|vodafone\s*cash)\b/i },
  { code: 'at_money', name: 'AT Money', accountType: 'mobile_money', regex: /\b(at\s*money|airteltigo\s*money|airteltigo)\b/i },
  { code: 'mpesa', name: 'M-Pesa', accountType: 'mobile_money', regex: /\bm-?pesa\b/i },
  { code: 'gcb', name: 'GCB Bank', accountType: 'bank', regex: /\bgcb(\s+bank)?\b/i },
  { code: 'ecobank', name: 'Ecobank', accountType: 'bank', regex: /\becobank\b/i },
  { code: 'stanbic', name: 'Stanbic Bank', accountType: 'bank', regex: /\bstanbic(\s+bank)?\b/i },
  { code: 'absa', name: 'Absa Bank', accountType: 'bank', regex: /\babsa(\s+bank)?\b/i },
  { code: 'calbank', name: 'CalBank', accountType: 'bank', regex: /\bcal\s*bank\b/i },
  { code: 'zenith', name: 'Zenith Bank', accountType: 'bank', regex: /\bzenith(\s+bank)?\b/i },
  { code: 'uba', name: 'UBA', accountType: 'bank', regex: /\buba(\s+ghana|\s+bank)?\b/i },
  { code: 'access', name: 'Access Bank', accountType: 'bank', regex: /\baccess\s+bank\b/i },
  { code: 'sc', name: 'Standard Chartered', accountType: 'bank', regex: /\bstandard\s+chartered\b/i },
  { code: 'gtbank', name: 'GTBank', accountType: 'bank', regex: /\b(gt\s*bank|guaranty\s+trust)\b/i },
  { code: 'fnb', name: 'First National Bank', accountType: 'bank', regex: /\b(first\s+national\s+bank|fnb)\b/i },
];

function normalizeCurrencyToken(raw: string): string {
  const upper = raw.trim().toUpperCase();
  if (upper === 'GHC' || upper === 'GH₵' || upper === 'GH¢' || upper === '₵' || upper === 'CEDIS' || upper === 'GHS') {
    return 'GHS';
  }
  if (upper === '$' || upper === 'US$' || upper === 'USD') return 'USD';
  if (upper === '€' || upper === 'EUR') return 'EUR';
  if (upper === '£' || upper === 'GBP') return 'GBP';
  if (upper === 'NGN' || upper === '₦') return 'NGN';
  if (upper === 'KES' || upper === 'KSH') return 'KES';
  return upper.slice(0, 3);
}

function detectProvider(text: string): ProviderPattern | null {
  for (const provider of PROVIDER_PATTERNS) {
    if (provider.regex.test(text)) {
      return provider;
    }
  }
  return null;
}

function detectDirection(text: string): 'income' | 'expense' | null {
  const lower = text.toLowerCase();

  // Strong income / credit indicators
  const incomePatterns = [
    /\bcredited\b/,
    /\bcredit\s+alert\b/,
    /\bpayment\s+received\b/,
    /\byou\s+have\s+received\b/,
    /\breceived\s+(?:for\s+)?(?:ghs|ghc|gh¢|₵|usd|eur|gbp|\$|€|£)/,
    /\bcash\s*in\b/,
    /\bdeposit(?:ed)?\b/,
    /\binward\s+transfer\b/,
    /\brefund\s+of\b/,
  ];

  // Strong expense / debit indicators
  const expensePatterns = [
    /\bdebited\b/,
    /\bdebit\s+alert\b/,
    /\bpayment\s+made\b/,
    /\byou\s+have\s+(?:sent|paid|transferred|withdrawn|purchased|bought)\b/,
    /\bcash\s*out\b/,
    /\bwithdrawal\b/,
    /\bpos\s+purchase\b/,
    /\batm\s+withdrawal\b/,
    /\bpaid\s+(?:for\s+)?(?:ghs|ghc|gh¢|₵|usd|eur|gbp|\$|€|£)/,
    /\btransfer\s+of\b/,
    /\bairtime\b/,
    /\bbundle\b/,
  ];

  const isIncome = incomePatterns.some((rx) => rx.test(lower));
  const isExpense = expensePatterns.some((rx) => rx.test(lower));

  if (isIncome && !isExpense) return 'income';
  if (isExpense && !isIncome) return 'expense';

  // Tie-break by earliest match position
  if (isIncome && isExpense) {
    const firstIncome = Math.min(
      ...incomePatterns.map((rx) => {
        const m = lower.match(rx);
        return m?.index ?? Number.MAX_SAFE_INTEGER;
      }),
    );
    const firstExpense = Math.min(
      ...expensePatterns.map((rx) => {
        const m = lower.match(rx);
        return m?.index ?? Number.MAX_SAFE_INTEGER;
      }),
    );
    return firstIncome < firstExpense ? 'income' : 'expense';
  }

  return null;
}

const CURRENCY_TOKEN = `(?:GHS|GHC|GH₵|GH¢|₵|USD|US\\$|EUR|GBP|NGN|KES|KSH|\\$|€|£)`;
const AMOUNT_NUMBER = `(\\d{1,3}(?:,\\d{3})*(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)`;

function stripBalanceAndFeeSegments(text: string): string {
  return text
    .replace(
      /(?:current\s+bal(?:ance)?|avail(?:able)?\s+bal(?:ance)?|new\s+bal(?:ance)?|bal(?:ance)?)\s*(?:is|:|=)?\s*(?:GHS|GHC|GH₵|GH¢|₵|USD|US\$|EUR|GBP|NGN|KES|KSH|\$|€|£)?\s*\d[\d,]*(?:\.\d{1,2})?/gi,
      ' ',
    )
    .replace(
      /(?:fee(?:\s+charged)?|e-?levy|charges?)\s*(?:is|:|=)?\s*(?:GHS|GHC|GH₵|GH¢|₵|USD|US\$|EUR|GBP|NGN|KES|KSH|\$|€|£)?\s*\d[\d,]*(?:\.\d{1,2})?/gi,
      ' ',
    );
}

function extractMainAmount(text: string, defaultCurrency: string): { amountMinor: number; currency: string } | null {
  const cleaned = stripBalanceAndFeeSegments(text);

  // Prefer currency-before-amount: "GHS 250.00" or "₵85.50"
  const curBefore = new RegExp(`(${CURRENCY_TOKEN})\\s*${AMOUNT_NUMBER}`, 'i');
  const matchBefore = cleaned.match(curBefore);
  if (matchBefore) {
    const currency = normalizeCurrencyToken(matchBefore[1]);
    const numeric = matchBefore[2].replace(/,/g, '');
    const minor = parseMajorToMinorUnits(numeric, getCurrencyDecimals(currency));
    if (minor !== null && minor > 0) {
      return { amountMinor: minor, currency };
    }
  }

  // Fallback amount-before-currency: "250.00 GHS"
  const curAfter = new RegExp(`${AMOUNT_NUMBER}\\s*(${CURRENCY_TOKEN})`, 'i');
  const matchAfter = cleaned.match(curAfter);
  if (matchAfter) {
    const currency = normalizeCurrencyToken(matchAfter[2]);
    const numeric = matchAfter[1].replace(/,/g, '');
    const minor = parseMajorToMinorUnits(numeric, getCurrencyDecimals(currency));
    if (minor !== null && minor > 0) {
      return { amountMinor: minor, currency };
    }
  }

  // Fallback labeled "Amt: 100.00"
  const labeled = new RegExp(`(?:amt|amount)\\s*[:=]?\\s*${AMOUNT_NUMBER}`, 'i');
  const matchLabeled = cleaned.match(labeled);
  if (matchLabeled) {
    const numeric = matchLabeled[1].replace(/,/g, '');
    const minor = parseMajorToMinorUnits(numeric, getCurrencyDecimals(defaultCurrency));
    if (minor !== null && minor > 0) {
      return { amountMinor: minor, currency: defaultCurrency };
    }
  }

  return null;
}

function extractFeeMinor(text: string, currency: string): number | null {
  const feeRx = new RegExp(
    `(?:fee(?:\\s+charged)?|charge)\\s*(?:is|:|=)?\\s*(?:${CURRENCY_TOKEN})?\\s*${AMOUNT_NUMBER}`,
    'i',
  );
  const match = text.match(feeRx);
  if (!match) return null;
  const numeric = match[1].replace(/,/g, '');
  const minor = parseMajorToMinorUnits(numeric, getCurrencyDecimals(currency), { allowZero: true });
  return minor !== null && minor > 0 ? minor : null;
}

function extractReferenceId(text: string): string | null {
  const patterns = [
    /(?:transaction\s*id|txn\s*id|trans\s*id|financial\s*transaction\s*id)\s*[:#-]?\s*([A-Z0-9-]{5,32})/i,
    /(?:ref(?:erence)?(?:\s*no|\s*id)?)\s*[:#-]?\s*([A-Z0-9-]{4,32})/i,
    /^([A-Z0-9]{10,24})\s+confirmed\b/i,
  ];
  for (const rx of patterns) {
    const match = text.match(rx);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return null;
}

function extractOccurredAt(text: string, fallbackNow = new Date()): string {
  // ISO date: 2026-12-15 (optional HH:MM)
  const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?\b/);
  if (isoMatch) {
    return combineDateAndTimeToIso(isoMatch[1], isoMatch[2] ?? '12:00');
  }

  // DD/MM/YYYY or DD-MM-YYYY (optional HH:MM)
  const dmyMatch = text.match(/\b(\d{2})[/-](\d{2})[/-](20\d{2})(?:\s+(?:at\s+)?(\d{2}:\d{2}))?\b/i);
  if (dmyMatch) {
    const [, dd, mm, yyyy, hhmm] = dmyMatch;
    return combineDateAndTimeToIso(`${yyyy}-${mm}-${dd}`, hhmm ?? '12:00');
  }

  return fallbackNow.toISOString();
}

function extractCounterpartyOrDesc(
  text: string,
  direction: 'income' | 'expense',
  provider: ProviderPattern | null,
): string {
  // Bank "Desc: ..." or "Narration: ..."
  const descMatch = text.match(
    /(?:desc(?:ription)?|narration|merchant)\s*[:=-]\s*([^.\n;]+?)(?=\s+(?:avail|bal|ref|current|fee|txn|trans|on\s+\d)|\s*[.\n;]|$)/i,
  );
  if (descMatch?.[1]?.trim()) {
    return descMatch[1].trim().slice(0, 100);
  }

  // MoMo "from X" (income) or "to X" (expense)
  const partyRx =
    direction === 'income'
      ? /\bfrom\s+([A-Za-z0-9 &'.-]{2,60}?)(?=\s+(?:on\s+|via\s+|current|new\s+bal|avail|bal|ref|transaction|txn|fee|at\s+\d)|\s*[.,\n]|$)/i
      : /\bto\s+([A-Za-z0-9 &'.-]{2,60}?)(?=\s+(?:on\s+|via\s+|current|new\s+bal|avail|bal|ref|transaction|txn|fee|at\s+\d)|\s*[.,\n]|$)/i;

  const partyMatch = text.match(partyRx);
  if (partyMatch?.[1]?.trim()) {
    const party = partyMatch[1].trim();
    const prefix = provider ? provider.name : direction === 'income' ? 'Received' : 'Payment';
    return `${prefix} ${direction === 'income' ? 'from' : 'to'} ${party}`.slice(0, 100);
  }

  if (provider) {
    return `${provider.name} ${direction === 'income' ? 'Credit' : 'Debit'}`;
  }
  return direction === 'income' ? 'SMS Credit Alert' : 'SMS Payment Alert';
}

/**
 * Parses a single bank or Mobile Money SMS alert into a structured transaction preview.
 * Returns null if the message does not contain a valid payment amount and direction.
 */
export function parseBankOrMomoSms(
  rawText: string,
  defaultCurrency = 'GHS',
  now = new Date(),
): ParsedSmsTransaction | null {
  const trimmed = rawText.trim();
  if (trimmed.length < 10) return null;

  const direction = detectDirection(trimmed);
  if (!direction) return null;

  const amountInfo = extractMainAmount(trimmed, defaultCurrency);
  if (!amountInfo) return null;

  const provider = detectProvider(trimmed);
  const feeMinor = extractFeeMinor(trimmed, amountInfo.currency);
  const referenceId = extractReferenceId(trimmed);
  const occurredAt = extractOccurredAt(trimmed, now);
  const title = extractCounterpartyOrDesc(trimmed, direction, provider);

  return {
    rawText: trimmed,
    transactionType: direction,
    amountMinor: amountInfo.amountMinor,
    feeMinor,
    currency: amountInfo.currency,
    title,
    institutionCode: provider?.code ?? null,
    institutionName: provider?.name ?? null,
    referenceId,
    occurredAt,
    confidence: provider && referenceId ? 'high' : 'medium',
  };
}

/**
 * Splits a multi-SMS clipboard paste (separated by blank lines) and parses every valid alert.
 */
export function parseMultipleSmsAlerts(
  rawBlock: string,
  defaultCurrency = 'GHS',
  now = new Date(),
): ParsedSmsTransaction[] {
  const chunks = rawBlock
    .split(/\n\s*\n+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const results: ParsedSmsTransaction[] = [];
  for (const chunk of chunks) {
    const parsed = parseBankOrMomoSms(chunk, defaultCurrency, now);
    if (parsed) {
      results.push(parsed);
    }
  }
  return results;
}

/**
 * Matches a parsed SMS alert to the best active user account (Fidelity Bank, MTN MoMo, etc.).
 */
export function matchAccountForSms(
  parsed: ParsedSmsTransaction,
  accounts: readonly Account[],
): Account | null {
  const active = accounts.filter((a) => !a.isArchived);
  if (active.length === 0) return null;

  // 1. Exact institutionCode match
  if (parsed.institutionCode) {
    const exact = active.find(
      (a) => a.institutionCode === parsed.institutionCode && a.currency === parsed.currency,
    );
    if (exact) return exact;

    const exactAnyCurrency = active.find((a) => a.institutionCode === parsed.institutionCode);
    if (exactAnyCurrency) return exactAnyCurrency;
  }

  // 2. Account name contains provider name
  if (parsed.institutionName) {
    const needle = parsed.institutionName.toLowerCase().split(' ')[0];
    const byName = active.find((a) => a.name.toLowerCase().includes(needle));
    if (byName) return byName;
  }

  // 3. Matching account type + currency
  const inferredType =
    parsed.institutionCode &&
    PROVIDER_PATTERNS.find((p) => p.code === parsed.institutionCode)?.accountType;
  if (inferredType) {
    const byType = active.find(
      (a) => a.accountType === inferredType && a.currency === parsed.currency,
    );
    if (byType) return byType;
  }

  // 4. First account in same currency
  return active.find((a) => a.currency === parsed.currency) ?? active[0];
}

/**
 * Suggests a default category for a parsed SMS transaction.
 */
export function matchCategoryForSms(
  parsed: ParsedSmsTransaction,
  categories: readonly Category[],
): Category | null {
  const matchingType = categories.filter((c) => c.categoryType === parsed.transactionType);
  if (matchingType.length === 0) return null;

  const lower = `${parsed.title} ${parsed.rawText}`.toLowerCase();
  if (parsed.transactionType === 'income') {
    if (/\bsalary|payroll\b/.test(lower)) {
      return matchingType.find((c) => c.name.toLowerCase() === 'salary') ?? matchingType[0];
    }
    return matchingType.find((c) => c.name.toLowerCase().includes('other')) ?? matchingType[0];
  }

  if (/\b(ecg|water|gwcl|airtime|bundle|data|internet|dstv|utility)\b/.test(lower)) {
    return matchingType.find((c) => c.name.toLowerCase() === 'utilities') ?? matchingType[0];
  }
  if (/\b(shoprite|mall|market|grocery|supermarket|kfc|restaurant|food)\b/.test(lower)) {
    return matchingType.find((c) => c.name.toLowerCase() === 'food') ?? matchingType[0];
  }
  if (/\b(uber|bolt|fuel|shell|goil|total|transport)\b/.test(lower)) {
    return matchingType.find((c) => c.name.toLowerCase() === 'transport') ?? matchingType[0];
  }
  if (/\b(pharmacy|hospital|clinic|health)\b/.test(lower)) {
    return matchingType.find((c) => c.name.toLowerCase() === 'health') ?? matchingType[0];
  }

  return matchingType.find((c) => c.name.toLowerCase().includes('other')) ?? matchingType[0];
}

export function buildSmsReceiptTag(referenceId: string | null): string | null {
  return referenceId ? `SMS:${referenceId}` : null;
}

/**
 * Detects whether an SMS transaction with the same reference ID has already been imported.
 */
export function isDuplicateSmsTransaction(
  parsed: ParsedSmsTransaction,
  existingTransactions: readonly Transaction[],
): boolean {
  if (!parsed.referenceId) return false;
  const tag = buildSmsReceiptTag(parsed.referenceId)?.toLowerCase();
  const refNeedle = parsed.referenceId.toLowerCase();

  return existingTransactions.some((tx) => {
    if (tx.deletedAt) return false;
    if (tx.receiptUrl && tx.receiptUrl.toLowerCase() === tag) return true;
    if (tx.notes && tx.notes.toLowerCase().includes(refNeedle)) return true;
    return false;
  });
}

export function formatSmsDateLabel(iso: string): string {
  return formatLocalIsoDate(new Date(iso));
}
