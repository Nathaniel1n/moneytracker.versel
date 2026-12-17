import { describe, expect, it } from '@jest/globals';

import {
  buildFaviconUrl,
  getInstitutionByCode,
  getInstitutionLogoUrl,
  getInstitutionsForAccountType,
  resolveCustomLogoUrl,
} from '@/constants/institutions';

describe('Financial Institution Logos & Favicons', () => {
  it('returns bank presets for bank/savings and mobile money presets for mobile_money', () => {
    const momo = getInstitutionsForAccountType('mobile_money');
    const banks = getInstitutionsForAccountType('bank');
    const cash = getInstitutionsForAccountType('cash');

    expect(momo.some((i) => i.code === 'mtn_momo')).toBe(true);
    expect(momo.some((i) => i.code === 'telecel_cash')).toBe(true);
    expect(banks[0]?.code).toBe('fidelity');
    expect(banks.some((i) => i.code === 'gcb')).toBe(true);
    expect(banks.some((i) => i.code === 'ecobank')).toBe(true);
    expect(cash).toHaveLength(0);
  });

  it('resolves verified direct official favicons for Fidelity Bank and fallback Google favicons', () => {
    const fidelity = getInstitutionByCode('fidelity');
    expect(fidelity).toBeDefined();
    expect(getInstitutionLogoUrl(fidelity!)).toBe('https://www.fidelitybank.com.gh/favicon.ico');

    const mtn = getInstitutionByCode('mtn_momo');
    expect(mtn).toBeDefined();
    expect(buildFaviconUrl(mtn!.domain)).toBe(
      'https://www.google.com/s2/favicons?domain=mtn.com.gh&sz=128',
    );
    expect(resolveCustomLogoUrl('gcbbank.com.gh')).toBe(
      'https://www.google.com/s2/favicons?domain=gcbbank.com.gh&sz=128',
    );
  });

  it('preserves direct HTTPS image URLs and rejects insecure or malformed inputs', () => {
    expect(resolveCustomLogoUrl('https://cdn.example.com/logo.png')).toBe(
      'https://cdn.example.com/logo.png',
    );
    expect(resolveCustomLogoUrl('https://ecobank.com/gh/personal-banking')).toBe(
      'https://www.google.com/s2/favicons?domain=ecobank.com&sz=128',
    );
    expect(resolveCustomLogoUrl('http://insecure.example.com/logo.png')).toBeNull();
    expect(resolveCustomLogoUrl('javascript:alert(1)')).toBeNull();
    expect(resolveCustomLogoUrl('not a domain')).toBeNull();
  });
});
