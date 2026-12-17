import type { AccountType } from '@/types/finance';

export interface FinancialInstitutionPreset {
  code: string;
  name: string;
  shortCode: string;
  accountType: Extract<AccountType, 'bank' | 'mobile_money'>;
  domain: string;
  faviconUrl?: string;
  brandBg: string;
  brandFg: string;
}

export const MOBILE_MONEY_INSTITUTIONS: readonly FinancialInstitutionPreset[] = [
  {
    code: 'mtn_momo',
    name: 'MTN MoMo',
    shortCode: 'MTN',
    accountType: 'mobile_money',
    domain: 'mtn.com.gh',
    brandBg: '#FFCC00',
    brandFg: '#111827',
  },
  {
    code: 'telecel_cash',
    name: 'Telecel Cash',
    shortCode: 'TEL',
    accountType: 'mobile_money',
    domain: 'telecelgroup.com',
    brandBg: '#E60000',
    brandFg: '#FFFFFF',
  },
  {
    code: 'at_money',
    name: 'AT Money',
    shortCode: 'AT',
    accountType: 'mobile_money',
    domain: 'at.com.gh',
    faviconUrl: 'https://www.at.com.gh/assets/img/at-logos/at-favicon.png',
    brandBg: '#0052CC',
    brandFg: '#FFFFFF',
  },
  {
    code: 'mpesa',
    name: 'M-Pesa',
    shortCode: 'MP',
    accountType: 'mobile_money',
    domain: 'safaricom.co.ke',
    brandBg: '#16A34A',
    brandFg: '#FFFFFF',
  },
  {
    code: 'paypal',
    name: 'PayPal',
    shortCode: 'PP',
    accountType: 'mobile_money',
    domain: 'paypal.com',
    brandBg: '#003087',
    brandFg: '#FFFFFF',
  },
];

export const BANK_INSTITUTIONS: readonly FinancialInstitutionPreset[] = [
  {
    code: 'fidelity',
    name: 'Fidelity Bank',
    shortCode: 'FB',
    accountType: 'bank',
    domain: 'fidelitybank.com.gh',
    faviconUrl: 'https://www.fidelitybank.com.gh/favicon.ico',
    brandBg: '#F58426',
    brandFg: '#FFFFFF',
  },
  {
    code: 'gcb',
    name: 'GCB Bank',
    shortCode: 'GCB',
    accountType: 'bank',
    domain: 'gcbbank.com.gh',
    faviconUrl: 'https://www.gcbbank.com.gh/favicon.ico',
    brandBg: '#B45309',
    brandFg: '#FFFFFF',
  },
  {
    code: 'ecobank',
    name: 'Ecobank',
    shortCode: 'ECO',
    accountType: 'bank',
    domain: 'ecobank.com',
    brandBg: '#005B82',
    brandFg: '#FFFFFF',
  },
  {
    code: 'stanbic',
    name: 'Stanbic Bank',
    shortCode: 'SB',
    accountType: 'bank',
    domain: 'stanbicbank.com.gh',
    faviconUrl: 'https://www.stanbicbank.com.gh/static_file/assets/favicons/apple-icon-72x72.png',
    brandBg: '#0033A1',
    brandFg: '#FFFFFF',
  },
  {
    code: 'absa',
    name: 'Absa Bank',
    shortCode: 'AB',
    accountType: 'bank',
    domain: 'absa.com.gh',
    brandBg: '#AF144B',
    brandFg: '#FFFFFF',
  },
  {
    code: 'calbank',
    name: 'CalBank',
    shortCode: 'CAL',
    accountType: 'bank',
    domain: 'calbank.net',
    brandBg: '#1D4ED8',
    brandFg: '#FFFFFF',
  },
  {
    code: 'zenith',
    name: 'Zenith Bank',
    shortCode: 'ZB',
    accountType: 'bank',
    domain: 'zenithbank.com.gh',
    faviconUrl:
      'https://www.zenithbank.com.gh/media/0kcn4w4t/zenith-logo-without-text.png?width=72&height=72',
    brandBg: '#DC2626',
    brandFg: '#FFFFFF',
  },
  {
    code: 'uba',
    name: 'UBA',
    shortCode: 'UBA',
    accountType: 'bank',
    domain: 'ubaghana.com',
    brandBg: '#B91C1C',
    brandFg: '#FFFFFF',
  },
  {
    code: 'access',
    name: 'Access Bank',
    shortCode: 'ACC',
    accountType: 'bank',
    domain: 'accessbankplc.com',
    brandBg: '#C2410C',
    brandFg: '#FFFFFF',
  },
  {
    code: 'sc',
    name: 'Standard Chartered',
    shortCode: 'SC',
    accountType: 'bank',
    domain: 'sc.com',
    brandBg: '#047857',
    brandFg: '#FFFFFF',
  },
  {
    code: 'gtbank',
    name: 'GTBank',
    shortCode: 'GTB',
    accountType: 'bank',
    domain: 'gtbghana.com',
    brandBg: '#DD4F05',
    brandFg: '#FFFFFF',
  },
  {
    code: 'fnb',
    name: 'First National Bank',
    shortCode: 'FNB',
    accountType: 'bank',
    domain: 'firstnationalbank.com.gh',
    brandBg: '#0D9488',
    brandFg: '#FFFFFF',
  },
  {
    code: 'wise',
    name: 'Wise',
    shortCode: 'WS',
    accountType: 'bank',
    domain: 'wise.com',
    brandBg: '#163300',
    brandFg: '#9FE870',
  },
  {
    code: 'revolut',
    name: 'Revolut',
    shortCode: 'REV',
    accountType: 'bank',
    domain: 'revolut.com',
    brandBg: '#111827',
    brandFg: '#FFFFFF',
  },
];

export const ALL_FINANCIAL_INSTITUTIONS: readonly FinancialInstitutionPreset[] = [
  ...MOBILE_MONEY_INSTITUTIONS,
  ...BANK_INSTITUTIONS,
];

export function buildFaviconUrl(domain: string): string {
  const cleanDomain = domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0];
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(cleanDomain)}&sz=128`;
}

export function getInstitutionLogoUrl(preset: FinancialInstitutionPreset): string {
  return preset.faviconUrl ?? buildFaviconUrl(preset.domain);
}

export function getInstitutionByCode(
  code: string | null | undefined,
): FinancialInstitutionPreset | undefined {
  if (!code) return undefined;
  return ALL_FINANCIAL_INSTITUTIONS.find((item) => item.code === code);
}

export function getInstitutionsForAccountType(
  accountType: AccountType,
): readonly FinancialInstitutionPreset[] {
  if (accountType === 'mobile_money') return MOBILE_MONEY_INSTITUTIONS;
  if (accountType === 'bank' || accountType === 'savings') return BANK_INSTITUTIONS;
  return [];
}

/**
 * Normalizes a custom bank/provider website domain or HTTPS image URL into a safe logo URL.
 * Returns null if blank or invalid.
 */
export function resolveCustomLogoUrl(rawInput: string | null | undefined): string | null {
  const trimmed = (rawInput ?? '').trim();
  if (!trimmed) return null;

  if (/^https:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') return null;
      const pathname = parsed.pathname.toLowerCase();
      const looksLikeDirectImage =
        pathname.endsWith('.png') ||
        pathname.endsWith('.jpg') ||
        pathname.endsWith('.jpeg') ||
        pathname.endsWith('.webp') ||
        pathname.endsWith('.ico') ||
        parsed.hostname === 'www.google.com';
      return looksLikeDirectImage ? trimmed : buildFaviconUrl(parsed.hostname);
    } catch {
      return null;
    }
  }

  // Plain domain such as "gcbbank.com.gh"
  const domainCandidate = trimmed.toLowerCase().replace(/^www\./, '').split('/')[0];
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domainCandidate)) {
    return buildFaviconUrl(domainCandidate);
  }

  return null;
}
