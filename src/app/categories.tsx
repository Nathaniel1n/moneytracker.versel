import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  AppTextInput,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorBanner,
  ScreenContainer,
} from '@/components/ui';
import { CATEGORY_COLOR_OPTIONS, CATEGORY_ICON_OPTIONS } from '@/constants/categories';
import { useFinance } from '@/features/finance/FinanceContext';
import { Layout, Radii, Spacing, useAppTheme } from '@/theme';
import type { Category, CategoryType } from '@/types/finance';
import { validateRequiredText } from '@/utils/validation';

/**
 * Manage default and custom income/expense categories with safe transaction reassignment before deletion.
 */
export default function CategoriesScreen() {
  const { colors } = useAppTheme();
  const {
    categories,
    addCategory,
    editCategory,
    getCategoryUsageCount,
    removeCategory,
  } = useFinance();
  const router = useRouter();

  const [activeType, setActiveType] = useState<CategoryType>('expense');
  const [showForm, setShowForm] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string>(CATEGORY_ICON_OPTIONS[0]);
  const [color, setColor] = useState<string>(CATEGORY_COLOR_OPTIONS[0]);
  const [nameError, setNameError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const [deletingTarget, setDeletingTarget] = useState<Category | null>(null);
  const [usageCount, setUsageCount] = useState(0);
  const [replacementId, setReplacementId] = useState<string>('');
  const [deleting, setDeleting] = useState(false);

  const visibleCategories = useMemo(
    () => categories.filter((cat) => cat.categoryType === activeType),
    [categories, activeType],
  );

  const replacementCandidates = useMemo(
    () =>
      deletingTarget
        ? categories.filter(
            (cat) =>
              cat.categoryType === deletingTarget.categoryType && cat.id !== deletingTarget.id,
          )
        : [],
    [categories, deletingTarget],
  );

  function openCreateForm() {
    setEditingCategory(null);
    setName('');
    setIcon(CATEGORY_ICON_OPTIONS[0]);
    setColor(CATEGORY_COLOR_OPTIONS[0]);
    setNameError(undefined);
    setFormError(undefined);
    setShowForm(true);
  }

  function openEditForm(category: Category) {
    setEditingCategory(category);
    setName(category.name);
    setIcon(category.icon);
    setColor(category.color ?? CATEGORY_COLOR_OPTIONS[0]);
    setNameError(undefined);
    setFormError(undefined);
    setShowForm(true);
  }

  async function handleSave() {
    setFormError(undefined);
    const check = validateRequiredText(name, 'Category name', 60);
    setNameError(check.error);
    if (!check.valid) return;

    setSaving(true);
    try {
      const result = editingCategory
        ? await editCategory(editingCategory.id, {
            name: name.trim(),
            icon,
            color,
          })
        : await addCategory({
            name: name.trim(),
            categoryType: activeType,
            icon,
            color,
          });

      if (!result.ok) {
        setFormError(result.error ?? 'Unable to save category.');
        return;
      }

      setShowForm(false);
      setEditingCategory(null);
    } finally {
      setSaving(false);
    }
  }

  async function initiateDelete(category: Category) {
    setFormError(undefined);
    const count = await getCategoryUsageCount(category.id);
    const candidates = categories.filter(
      (cat) => cat.categoryType === category.categoryType && cat.id !== category.id,
    );

    if (count > 0 && candidates.length === 0) {
      setFormError(
        `Cannot delete "${category.name}" because ${count} transaction(s) use it and no other ${category.categoryType} category exists to reassign them.`,
      );
      return;
    }

    setUsageCount(count);
    setReplacementId(candidates[0]?.id ?? '');
    setDeletingTarget(category);
  }

  async function confirmDelete() {
    if (!deletingTarget) return;
    setDeleting(true);
    try {
      const result = await removeCategory(
        deletingTarget.id,
        usageCount > 0 ? replacementId : undefined,
      );
      if (!result.ok) {
        setFormError(result.error ?? 'Unable to delete category.');
      }
    } finally {
      setDeleting(false);
      setDeletingTarget(null);
    }
  }

  return (
    <ScreenContainer bottomPadding={Spacing.xxl}>
      <View style={styles.headerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <AppText variant="title">Categories</AppText>
          <AppText variant="caption" color="textSecondary">
            Organize income and spending cleanly
          </AppText>
        </View>
        <Button
          label={showForm ? 'Close' : 'Add'}
          icon={showForm ? 'close-outline' : 'add-outline'}
          onPress={() => (showForm ? setShowForm(false) : openCreateForm())}
        />
      </View>

      <View
        style={[
          styles.typeBar,
          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
        ]}>
        {(['expense', 'income'] as const).map((typeKey) => {
          const selected = activeType === typeKey;
          return (
            <Pressable
              key={typeKey}
              onPress={() => {
                setActiveType(typeKey);
                setShowForm(false);
              }}
              style={[
                styles.typeSegment,
                selected && { backgroundColor: colors.surface, borderColor: colors.borderStrong },
              ]}>
              <AppText
                variant="bodyMedium"
                style={{
                  color: selected ? colors.text : colors.textSecondary,
                  fontWeight: selected ? '700' : '500',
                }}>
                {typeKey === 'expense' ? 'Expense Categories' : 'Income Categories'}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      {formError ? <ErrorBanner title="Category action failed" message={formError} /> : null}

      {showForm ? (
        <Card padding="lg">
          <View style={styles.formStack}>
            <AppText variant="heading">
              {editingCategory ? 'Edit Category' : `New ${activeType} Category`}
            </AppText>

            <AppTextInput
              label="Category Name"
              value={name}
              onChangeText={(value) => {
                setName(value);
                if (nameError) setNameError(undefined);
              }}
              error={nameError}
              placeholder="e.g. Fuel, Childcare, Consulting"
              editable={!saving}
            />

            <View style={styles.fieldGroup}>
              <AppText variant="label" color="textSecondary">
                ICON
              </AppText>
              <View style={styles.iconGrid}>
                {CATEGORY_ICON_OPTIONS.map((iconName) => {
                  const selected = icon === iconName;
                  return (
                    <Pressable
                      key={iconName}
                      onPress={() => setIcon(iconName)}
                      style={[
                        styles.iconChoice,
                        {
                          backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                          borderColor: selected ? colors.primary : colors.border,
                        },
                      ]}>
                      <Ionicons
                        name={iconName as keyof typeof Ionicons.glyphMap}
                        size={18}
                        color={selected ? colors.primary : colors.textSecondary}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <AppText variant="label" color="textSecondary">
                COLOR
              </AppText>
              <View style={styles.colorRow}>
                {CATEGORY_COLOR_OPTIONS.map((hex) => {
                  const selected = color === hex;
                  return (
                    <Pressable
                      key={hex}
                      onPress={() => setColor(hex)}
                      style={[
                        styles.colorDot,
                        {
                          backgroundColor: hex,
                          borderColor: selected ? colors.text : 'transparent',
                          borderWidth: selected ? 3 : 0,
                        },
                      ]}
                    />
                  );
                })}
              </View>
            </View>

            <Button
              label={editingCategory ? 'Save Category' : 'Create Category'}
              onPress={() => {
                void handleSave();
              }}
              loading={saving}
              fullWidth
            />
          </View>
        </Card>
      ) : null}

      {deletingTarget && usageCount > 0 ? (
        <Card padding="lg" style={{ borderColor: colors.warning }}>
          <View style={styles.formStack}>
            <AppText variant="heading">Reassign Transactions Before Deleting</AppText>
            <AppText variant="body" color="textSecondary">
              &ldquo;{deletingTarget.name}&rdquo; is used by {usageCount} transaction(s). Choose a
              replacement category:
            </AppText>
            <View style={styles.pillWrap}>
              {replacementCandidates.map((cand) => {
                const selected = replacementId === cand.id;
                return (
                  <Pressable
                    key={cand.id}
                    onPress={() => setReplacementId(cand.id)}
                    style={[
                      styles.replacePill,
                      {
                        backgroundColor: selected ? colors.primary : colors.surfaceMuted,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}>
                    <AppText
                      variant="caption"
                      style={{
                        color: selected ? colors.onPrimary : colors.text,
                        fontWeight: selected ? '700' : '500',
                      }}>
                      {cand.name}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.reassignActions}>
              <Button
                label="Cancel"
                variant="outline"
                onPress={() => setDeletingTarget(null)}
                style={styles.reassignBtn}
              />
              <Button
                label="Reassign & Delete"
                variant="danger"
                loading={deleting}
                onPress={() => {
                  void confirmDelete();
                }}
                style={styles.reassignBtn}
              />
            </View>
          </View>
        </Card>
      ) : null}

      <View style={styles.listStack}>
        {visibleCategories.map((cat) => (
          <Card key={cat.id} padding="md">
            <View style={styles.catRow}>
              <View
                style={[
                  styles.catIconBox,
                  { backgroundColor: colors.surfaceMuted },
                ]}>
                <Ionicons
                  name={cat.icon as keyof typeof Ionicons.glyphMap}
                  size={18}
                  color={cat.color ?? colors.primary}
                />
              </View>
              <View style={styles.catInfo}>
                <AppText variant="bodyMedium">{cat.name}</AppText>
              </View>
              {cat.isDefault ? <Badge label="Default" tone="neutral" /> : null}
              <Pressable onPress={() => openEditForm(cat)} style={styles.iconAction}>
                <Ionicons name="pencil-outline" size={18} color={colors.textSecondary} />
              </Pressable>
              <Pressable
                onPress={() => {
                  void initiateDelete(cat);
                }}
                style={styles.iconAction}>
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
              </Pressable>
            </View>
          </Card>
        ))}
      </View>

      <ConfirmDialog
        visible={deletingTarget !== null && usageCount === 0}
        title="Delete category?"
        message={`Delete "${deletingTarget?.name ?? ''}"? No active transactions reference this category.`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
        onCancel={() => setDeletingTarget(null)}
        onConfirm={() => {
          void confirmDelete();
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingTop: Spacing.xs,
  },
  backBtn: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  typeBar: {
    flexDirection: 'row',
    padding: Spacing.xs,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  typeSegment: {
    flex: 1,
    minHeight: Layout.minTouchTarget - 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  formStack: {
    gap: Spacing.md,
  },
  fieldGroup: {
    gap: Spacing.xs,
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  iconChoice: {
    width: 40,
    height: 40,
    borderRadius: Radii.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: Radii.pill,
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  replacePill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  reassignActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  reassignBtn: {
    flex: 1,
  },
  listStack: {
    gap: Spacing.sm,
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  catIconBox: {
    width: 36,
    height: 36,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catInfo: {
    flex: 1,
  },
  iconAction: {
    padding: Spacing.xs,
  },
});
