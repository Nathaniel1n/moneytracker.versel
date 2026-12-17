import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import {
  getInstitutionByCode,
  getInstitutionLogoUrl,
} from '@/constants/institutions';
import { Radii, useAppTheme } from '@/theme';
import type { AccountType } from '@/types/finance';

export interface AccountLogoProps {
  accountType: AccountType;
  institutionCode?: string | null;
  institutionName?: string | null;
  logoUrl?: string | null;
  size?: number;
}

const FALLBACK_ICON: Record<AccountType, keyof typeof Ionicons.glyphMap> = {
  cash: 'cash-outline',
  bank: 'business-outline',
  mobile_money: 'phone-portrait-outline',
  savings: 'shield-outline',
  other: 'wallet-outline',
};

/**
 * Renders a bank or mobile-money favicon/logo with a crisp branded monogram
 * or account-type icon fallback when offline or when a remote favicon cannot load.
 */
export function AccountLogo({
  accountType,
  institutionCode,
  institutionName,
  logoUrl,
  size = 42,
}: AccountLogoProps) {
  const { colors } = useAppTheme();
  const [failedUri, setFailedUri] = useState<string | null>(null);

  const preset = getInstitutionByCode(institutionCode);
  const resolvedUri = logoUrl || (preset ? getInstitutionLogoUrl(preset) : null);
  const showImage = Boolean(resolvedUri) && failedUri !== resolvedUri;

  const radius = size <= 24 ? Radii.sm : Radii.md;
  const imageSize = Math.round(size * 0.64);

  if (showImage && resolvedUri) {
    return (
      <View
        style={[
          styles.container,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: '#FFFFFF',
            borderColor: colors.border,
            borderWidth: 1,
          },
        ]}>
        <Image
          source={{ uri: resolvedUri }}
          style={{ width: imageSize, height: imageSize, borderRadius: 4 }}
          resizeMode="contain"
          onError={() => setFailedUri(resolvedUri)}
        />
      </View>
    );
  }

  if (preset) {
    return (
      <View
        style={[
          styles.container,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: preset.brandBg,
          },
        ]}>
        <Text
          numberOfLines={1}
          style={[
            styles.monogram,
            {
              color: preset.brandFg,
              fontSize: Math.max(9, Math.round(size * 0.28)),
            },
          ]}>
          {preset.shortCode}
        </Text>
      </View>
    );
  }

  if (institutionName && institutionName.trim().length > 0) {
    const initials = institutionName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
    return (
      <View
        style={[
          styles.container,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: colors.primarySoft,
          },
        ]}>
        <Text
          numberOfLines={1}
          style={[
            styles.monogram,
            {
              color: colors.primary,
              fontSize: Math.max(10, Math.round(size * 0.3)),
            },
          ]}>
          {initials}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: colors.primarySoft,
        },
      ]}>
      <Ionicons
        name={FALLBACK_ICON[accountType] ?? 'wallet-outline'}
        size={Math.round(size * 0.48)}
        color={colors.primary}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  monogram: {
    fontWeight: '800',
    letterSpacing: 0.3,
  },
});
