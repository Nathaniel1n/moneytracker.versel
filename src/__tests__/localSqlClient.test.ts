import { describe, expect, it } from '@jest/globals';

import { evaluateBackendConfig } from '@/services/supabase/config';

describe('Backend Mode Resolution', () => {
  it('defaults to local-sql mode when Supabase placeholders or no credentials are present', () => {
    expect(evaluateBackendConfig(undefined, undefined, undefined)).toEqual({
      mode: 'local-sql',
      isConfigured: true,
    });

    expect(
      evaluateBackendConfig(
        undefined,
        'https://your-project-ref.supabase.co',
        'your-supabase-public-anon-key',
      ),
    ).toEqual({ mode: 'local-sql', isConfigured: true });
  });

  it('selects supabase mode when valid Supabase credentials are provided unless overridden', () => {
    expect(
      evaluateBackendConfig(undefined, 'https://validproject.supabase.co', 'valid-anon-key-123'),
    ).toEqual({ mode: 'supabase', isConfigured: true });

    expect(
      evaluateBackendConfig('local', 'https://validproject.supabase.co', 'valid-anon-key-123'),
    ).toEqual({ mode: 'local-sql', isConfigured: true });
  });

  it('requires Supabase env vars when running on a public hosted web deployment like Vercel', () => {
    const hostedResult = evaluateBackendConfig(undefined, undefined, undefined, true);
    expect(hostedResult.mode).toBe('supabase');
    expect(hostedResult.isConfigured).toBe(false);
    expect(hostedResult.reason).toContain('Vercel');
  });
});
