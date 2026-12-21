import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  ImagePlus,
  Pencil,
  Plus,
  Power,
  Save,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import {
  PAYMENT_METHOD_ID_PATTERN,
  createEmptyCustomMethod,
  getMethodDisplayName,
  moveMethodOrder,
  sanitizeMethodId,
  setPrimaryMethod,
} from '../../core/payments/config';
import {
  canFitQrInFirestore,
  compressQrImageToDataUrl,
  estimateDataUrlBytes,
  isSafeQrImageSrc,
} from '../../core/payments/qrImage';
import type { PaymentMethodConfig, PaymentMethodType } from '../../types/auth';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Surface } from '../ui/Surface';
import { inputClassName, selectClassName } from '../../features/dashboards/DashboardUI';
import { PaymentMethodsShowcase } from './PaymentMethodsShowcase';

export interface PaymentMethodsManagerProps {
  methods: PaymentMethodConfig[];
  saving: boolean;
  onSaveAll: (nextMethods: PaymentMethodConfig[]) => Promise<void>;
  onFeedback: (feedback: { type: 'ok' | 'err' | 'info'; text: string } | null) => void;
}

export function PaymentMethodsManager({
  methods,
  saving,
  onSaveAll,
  onFeedback,
}: PaymentMethodsManagerProps) {
  const { t, locale } = useApp();

  const [draftMethods, setDraftMethods] = useState<PaymentMethodConfig[]>(methods);
  const [editingMethod, setEditingMethod] = useState<PaymentMethodConfig | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [editorNotice, setEditorNotice] = useState<string | null>(null);
  const [pendingQrDataUrl, setPendingQrDataUrl] = useState<string | null>(null);
  const [pendingQrBytes, setPendingQrBytes] = useState<number>(0);
  const [compressingQr, setCompressingQr] = useState(false);
  const [savingQr, setSavingQr] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewSelectedId, setPreviewSelectedId] = useState<string>(methods[0]?.id ?? 'qi_card');
  const [dirty, setDirty] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftMethods(methods);
    setDirty(false);
    setPreviewSelectedId((prev) =>
      methods.some((m) => m.id === prev) ? prev : (methods[0]?.id ?? 'qi_card')
    );
  }, [methods]);

  const resetEditor = () => {
    setEditorError(null);
    setEditorNotice(null);
    setPendingQrDataUrl(null);
    setPendingQrBytes(0);
    setCompressingQr(false);
    setSavingQr(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setEditingMethod(null);
    setIsNew(false);
  };

  const openEdit = (method: PaymentMethodConfig) => {
    resetEditor();
    setEditingMethod({ ...method });
    setIsNew(false);
  };

  const openNew = () => {
    resetEditor();
    setEditingMethod(createEmptyCustomMethod(draftMethods.length));
    setIsNew(true);
  };

  const updateList = (next: PaymentMethodConfig[]) => {
    setDraftMethods(next);
    setDirty(true);
  };

  const handleToggleEnabled = (id: string) => {
    updateList(
      draftMethods.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m))
    );
  };

  const handleToggleVisible = (id: string) => {
    updateList(
      draftMethods.map((m) => (m.id === id ? { ...m, visible: !m.visible } : m))
    );
  };

  const handleSetPrimary = (id: string) => {
    updateList(setPrimaryMethod(draftMethods, id));
  };

  const handleMove = (id: string, direction: 'up' | 'down') => {
    updateList(moveMethodOrder(draftMethods, id, direction));
  };

  const handleDeleteCustom = async (method: PaymentMethodConfig) => {
    if (method.id === 'qi_card' || method.id === 'zain_cash') {
      return;
    }
    const filtered = draftMethods
      .filter((m) => m.id !== method.id)
      .map((m, idx) => ({ ...m, sortOrder: idx }));
    const next = filtered.some((m) => m.isPrimary)
      ? filtered
      : filtered.map((m, idx) => ({ ...m, isPrimary: idx === 0 }));
    await onSaveAll(next);
  };

  const mapQrError = (err: unknown): string => {
    const code = err instanceof Error ? err.message : '';
    switch (code) {
      case 'invalid_type':
        return t.paymentsSystem.qrInvalidTypeError;
      case 'file_too_large':
      case 'qr_too_large':
        return t.paymentsSystem.qrTooLargeError;
      case 'budget_exceeded':
        return t.paymentsSystem.qrBudgetExceededError;
      default:
        return t.paymentsSystem.qrDecodeError;
    }
  };

  const handleSelectQrFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !editingMethod) return;

    setEditorError(null);
    setEditorNotice(null);
    setCompressingQr(true);
    try {
      const compressed = await compressQrImageToDataUrl(file);
      const targetList = isNew ? [...draftMethods, editingMethod] : draftMethods;
      if (!canFitQrInFirestore(targetList, editingMethod.id, compressed.dataUrl)) {
        setEditorError(t.paymentsSystem.qrBudgetExceededError);
        return;
      }
      setPendingQrDataUrl(compressed.dataUrl);
      setPendingQrBytes(compressed.byteLength);
      setEditingMethod((prev) => (prev ? { ...prev, enableQr: true } : prev));
    } catch (err) {
      setEditorError(mapQrError(err));
    } finally {
      setCompressingQr(false);
    }
  };

  const handleSaveQrOnly = async () => {
    if (!editingMethod || !pendingQrDataUrl) return;
    setEditorError(null);
    setEditorNotice(null);

    if (isNew) {
      // For a brand-new method not yet created, stage into editingMethod so main save persists it together.
      setEditingMethod((prev) =>
        prev
          ? { ...prev, qrImageUrl: pendingQrDataUrl, qrStoragePath: '', enableQr: true }
          : prev
      );
      setPendingQrDataUrl(null);
      setPendingQrBytes(0);
      setEditorNotice(t.paymentsSystem.qrSavedNote);
      return;
    }

    if (!canFitQrInFirestore(draftMethods, editingMethod.id, pendingQrDataUrl)) {
      setEditorError(t.paymentsSystem.qrBudgetExceededError);
      return;
    }

    const updatedMethod: PaymentMethodConfig = {
      ...editingMethod,
      qrImageUrl: pendingQrDataUrl,
      qrStoragePath: '',
      enableQr: true,
    };
    const nextList = draftMethods.map((m) => (m.id === updatedMethod.id ? updatedMethod : m));

    setSavingQr(true);
    try {
      await onSaveAll(nextList);
      setEditingMethod(updatedMethod);
      setPendingQrDataUrl(null);
      setPendingQrBytes(0);
      setEditorNotice(t.paymentsSystem.qrSavedNote);
    } catch (err) {
      setEditorError(
        err instanceof Error && err.message === 'budget_exceeded'
          ? t.paymentsSystem.qrBudgetExceededError
          : t.adminDashboard.updateError
      );
    } finally {
      setSavingQr(false);
    }
  };

  const handleDeleteQr = async () => {
    if (!editingMethod) return;
    setEditorError(null);
    setEditorNotice(null);

    // If an unsaved preview is active, simply discard it and restore the previously saved QR image.
    if (pendingQrDataUrl) {
      setPendingQrDataUrl(null);
      setPendingQrBytes(0);
      return;
    }

    if (!editingMethod.qrImageUrl) return;

    if (isNew) {
      setEditingMethod((prev) => (prev ? { ...prev, qrImageUrl: '', qrStoragePath: '' } : prev));
      return;
    }

    const updatedMethod: PaymentMethodConfig = {
      ...editingMethod,
      qrImageUrl: '',
      qrStoragePath: '',
    };
    const nextList = draftMethods.map((m) => (m.id === updatedMethod.id ? updatedMethod : m));

    setSavingQr(true);
    try {
      await onSaveAll(nextList);
      setEditingMethod(updatedMethod);
      setEditorNotice(t.paymentsSystem.qrDeletedNote);
    } catch {
      setEditorError(t.adminDashboard.updateError);
    } finally {
      setSavingQr(false);
    }
  };

  const handleSaveEditor = async () => {
    if (!editingMethod) return;
    setEditorError(null);
    setEditorNotice(null);

    const nameAr = editingMethod.nameAr.trim();
    const nameEn = editingMethod.nameEn.trim();
    if (!nameAr && !nameEn) {
      setEditorError(t.paymentsSystem.validation.name_required);
      return;
    }

    const sanitizedId = isNew
      ? sanitizeMethodId(editingMethod.id || nameEn || nameAr)
      : editingMethod.id;
    if (!PAYMENT_METHOD_ID_PATTERN.test(sanitizedId)) {
      setEditorError(t.paymentsSystem.validation.duplicate_id);
      return;
    }
    if (isNew && draftMethods.some((m) => m.id === sanitizedId)) {
      setEditorError(t.paymentsSystem.validation.duplicate_id);
      return;
    }

    const effectiveQr = pendingQrDataUrl ?? (editingMethod.qrImageUrl ?? '').trim();
    const nextQrUrl = effectiveQr && isSafeQrImageSrc(effectiveQr) ? effectiveQr : '';
    const nextQrPath = pendingQrDataUrl ? '' : nextQrUrl ? (editingMethod.qrStoragePath ?? '').trim() : '';

    if (
      editingMethod.type !== 'cash' &&
      !editingMethod.enableNumber &&
      !(editingMethod.enableQr || Boolean(pendingQrDataUrl))
    ) {
      setEditorError(t.paymentsSystem.validation.channel_required);
      return;
    }

    const finalized: PaymentMethodConfig = {
      ...editingMethod,
      id: sanitizedId,
      nameAr: nameAr || nameEn,
      nameEn: nameEn || nameAr,
      beneficiaryName: (editingMethod.beneficiaryName ?? '').trim(),
      accountNumber: (editingMethod.accountNumber ?? '').trim(),
      instructions: (editingMethod.instructions ?? '').trim(),
      enableQr: pendingQrDataUrl ? true : editingMethod.enableQr,
      qrImageUrl: nextQrUrl,
      qrStoragePath: nextQrPath,
    };

    const nextList = isNew
      ? [...draftMethods, { ...finalized, sortOrder: draftMethods.length }]
      : draftMethods.map((m) => (m.id === finalized.id ? finalized : m));

    if (nextQrUrl && !canFitQrInFirestore(nextList, finalized.id, nextQrUrl)) {
      setEditorError(t.paymentsSystem.qrBudgetExceededError);
      return;
    }

    try {
      await onSaveAll(nextList);
      resetEditor();
    } catch (err) {
      setEditorError(
        err instanceof Error && err.message === 'budget_exceeded'
          ? t.paymentsSystem.qrBudgetExceededError
          : t.adminDashboard.updateError
      );
    }
  };

  const handlePersistList = async () => {
    onFeedback(null);
    await onSaveAll(draftMethods);
    setDirty(false);
  };

  const sortedMethods = [...draftMethods].sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="space-y-5">
      <Surface className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E3E6E8] pb-4 dark:border-[#232F29]">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {t.paymentsSystem.managerTitle}
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
              {t.paymentsSystem.managerSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setPreviewOpen(true)}>
              <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.paymentsSystem.previewButton}</span>
            </Button>
            <Button size="sm" onClick={openNew} disabled={saving}>
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.paymentsSystem.addMethodButton}</span>
            </Button>
          </div>
        </div>

        <div className="space-y-3">
          {sortedMethods.map((method, index) => {
            const name = getMethodDisplayName(method, locale);
            const isCore = method.id === 'qi_card' || method.id === 'zain_cash';
            return (
              <div
                key={method.id}
                className="flex flex-col gap-3 rounded-xl border border-[#E3E6E8] bg-[#F6F7F8]/70 p-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#232F29] dark:bg-[#0B100E]/70"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {isSafeQrImageSrc(method.qrImageUrl) ? (
                    <img
                      src={method.qrImageUrl}
                      alt={`${name} QR`}
                      className="h-14 w-14 shrink-0 rounded-lg border border-[#D4D9DC] bg-white object-contain p-1 dark:border-[#2A3831]"
                    />
                  ) : null}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                        {name}
                      </h3>
                      {method.isPrimary ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#064E3B] px-2 py-0.5 text-[11px] font-semibold text-white dark:bg-emerald-500 dark:text-[#0B120F]">
                          <Star className="h-3 w-3" aria-hidden="true" />
                          {t.paymentsSystem.primaryBadge}
                        </span>
                      ) : null}
                      <span
                        className={[
                          'text-[11px] font-semibold',
                          method.enabled
                            ? 'text-[#064E3B] dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400',
                        ].join(' ')}
                      >
                        {method.enabled
                          ? t.paymentsSystem.enabledLabel
                          : t.paymentsSystem.disabledLabel}
                      </span>
                      <span className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                        ·{' '}
                        {method.visible
                          ? t.paymentsSystem.visibleLabel
                          : t.paymentsSystem.hiddenLabel}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {method.beneficiaryName ? (
                        <span>
                          {t.paymentsSystem.beneficiaryNameLabel}: {method.beneficiaryName}
                        </span>
                      ) : null}
                      {method.accountNumber ? (
                        <span className="font-mono-tabular" dir="ltr">
                          {method.accountNumber}
                        </span>
                      ) : null}
                      <span>
                        {method.enableNumber ? '✓ # ' : ''}
                        {method.enableQr ? '✓ QR' : ''}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={index === 0 || saving}
                    onClick={() => handleMove(method.id, 'up')}
                    aria-label={t.paymentsSystem.moveUpLabel}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4D9DC] bg-white text-[#3F4A46] hover:bg-[#EFF1F2] disabled:opacity-40 dark:border-[#2A3831] dark:bg-[#121916] dark:text-[#C7D0CC] cursor-pointer"
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={index === sortedMethods.length - 1 || saving}
                    onClick={() => handleMove(method.id, 'down')}
                    aria-label={t.paymentsSystem.moveDownLabel}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4D9DC] bg-white text-[#3F4A46] hover:bg-[#EFF1F2] disabled:opacity-40 dark:border-[#2A3831] dark:bg-[#121916] dark:text-[#C7D0CC] cursor-pointer"
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </button>

                  {!method.isPrimary ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={() => handleSetPrimary(method.id)}
                    >
                      <Star className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.paymentsSystem.setPrimaryButton}</span>
                    </Button>
                  ) : null}

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => handleToggleEnabled(method.id)}
                  >
                    <Power className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {method.enabled
                        ? t.paymentsSystem.disabledLabel
                        : t.paymentsSystem.enabledLabel}
                    </span>
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => handleToggleVisible(method.id)}
                  >
                    {method.visible ? (
                      <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {method.visible
                        ? t.paymentsSystem.hiddenLabel
                        : t.paymentsSystem.visibleLabel}
                    </span>
                  </Button>

                  <Button
                    size="sm"
                    disabled={saving}
                    onClick={() => openEdit(method)}
                  >
                    <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.paymentsSystem.editButton}</span>
                  </Button>

                  {!isCore ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDeleteCustom(method)}
                      aria-label={t.paymentsSystem.deleteMethodButton}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-300 bg-white text-red-700 hover:bg-red-50 disabled:opacity-40 dark:border-red-500/40 dark:bg-[#121916] dark:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        {dirty ? (
          <div className="flex items-center justify-end gap-3 border-t border-[#E3E6E8] pt-4 dark:border-[#232F29]">
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => {
                setDraftMethods(methods);
                setDirty(false);
              }}
            >
              {t.paymentsSystem.cancelButton}
            </Button>
            <Button disabled={saving} onClick={() => void handlePersistList()}>
              {saving ? t.common.saving : t.paymentsSystem.saveAllButton}
            </Button>
          </div>
        ) : null}
      </Surface>

      {editingMethod ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isNew ? t.paymentsSystem.newMethodTitle : t.paymentsSystem.editMethodTitle}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-6 backdrop-blur-xs"
          onClick={resetEditor}
        >
          <div
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E3E6E8] bg-white p-5 sm:p-6 shadow-2xl space-y-5 dark:border-[#232F29] dark:bg-[#121916]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#E3E6E8] pb-3 dark:border-[#232F29]">
              <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {isNew ? t.paymentsSystem.newMethodTitle : t.paymentsSystem.editMethodTitle}
              </h3>
              <button
                type="button"
                onClick={resetEditor}
                aria-label={t.paymentsSystem.closeButton}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4D9DC] text-[#3F4A46] hover:bg-[#EFF1F2] dark:border-[#2A3831] dark:text-[#C7D0CC] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {editorError ? (
              <p
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-800 dark:border-red-500/30 dark:bg-red-950/35 dark:text-red-300"
              >
                {editorError}
              </p>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field id="pm-name-ar" label={t.paymentsSystem.methodNameArLabel}>
                <input
                  id="pm-name-ar"
                  value={editingMethod.nameAr}
                  onChange={(e) => setEditingMethod({ ...editingMethod, nameAr: e.target.value })}
                  className={inputClassName}
                />
              </Field>
              <Field id="pm-name-en" label={t.paymentsSystem.methodNameEnLabel}>
                <input
                  id="pm-name-en"
                  dir="ltr"
                  value={editingMethod.nameEn}
                  onChange={(e) => setEditingMethod({ ...editingMethod, nameEn: e.target.value })}
                  className={`${inputClassName} text-start`}
                />
              </Field>

              {isNew ? (
                <>
                  <Field id="pm-id" label={t.paymentsSystem.methodIdLabel}>
                    <input
                      id="pm-id"
                      dir="ltr"
                      value={editingMethod.id}
                      onChange={(e) =>
                        setEditingMethod({ ...editingMethod, id: e.target.value.toLowerCase() })
                      }
                      className={`${inputClassName} font-mono-tabular text-start`}
                    />
                  </Field>
                  <Field id="pm-type" label={t.paymentsSystem.methodTypeLabel}>
                    <select
                      id="pm-type"
                      value={editingMethod.type}
                      onChange={(e) =>
                        setEditingMethod({
                          ...editingMethod,
                          type: e.target.value as PaymentMethodType,
                        })
                      }
                      className={selectClassName}
                    >
                      <option value="custom">{t.paymentsSystem.methodTypes.custom}</option>
                      <option value="qi_card">{t.paymentsSystem.methodTypes.qi_card}</option>
                      <option value="zain_cash">{t.paymentsSystem.methodTypes.zain_cash}</option>
                      <option value="qr">{t.paymentsSystem.methodTypes.qr}</option>
                      <option value="cash">{t.paymentsSystem.methodTypes.cash}</option>
                    </select>
                  </Field>
                </>
              ) : null}

              <Field id="pm-beneficiary" label={t.paymentsSystem.beneficiaryNameLabel}>
                <input
                  id="pm-beneficiary"
                  value={editingMethod.beneficiaryName ?? ''}
                  onChange={(e) =>
                    setEditingMethod({ ...editingMethod, beneficiaryName: e.target.value })
                  }
                  placeholder={t.paymentsSystem.beneficiaryPlaceholder}
                  className={inputClassName}
                />
              </Field>

              <Field id="pm-number" label={t.paymentsSystem.accountNumberLabel}>
                <input
                  id="pm-number"
                  dir="ltr"
                  value={editingMethod.accountNumber ?? ''}
                  onChange={(e) =>
                    setEditingMethod({ ...editingMethod, accountNumber: e.target.value })
                  }
                  placeholder={t.paymentsSystem.accountNumberPlaceholder}
                  className={`${inputClassName} font-mono-tabular text-start`}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-[#E3E6E8] bg-[#F6F7F8] p-3.5 dark:border-[#232F29] dark:bg-[#0B100E]">
              <label className="flex items-center gap-2.5 text-sm font-medium text-[#0B120F] dark:text-[#F4F7F5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingMethod.enableNumber}
                  onChange={(e) =>
                    setEditingMethod({ ...editingMethod, enableNumber: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#064E3B]"
                />
                <span>{t.paymentsSystem.enableNumberLabel}</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm font-medium text-[#0B120F] dark:text-[#F4F7F5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingMethod.enableQr}
                  onChange={(e) =>
                    setEditingMethod({ ...editingMethod, enableQr: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#064E3B]"
                />
                <span>{t.paymentsSystem.enableQrLabel}</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm font-medium text-[#0B120F] dark:text-[#F4F7F5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingMethod.enabled}
                  onChange={(e) =>
                    setEditingMethod({ ...editingMethod, enabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#064E3B]"
                />
                <span>{t.paymentsSystem.enabledLabel}</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm font-medium text-[#0B120F] dark:text-[#F4F7F5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingMethod.visible}
                  onChange={(e) =>
                    setEditingMethod({ ...editingMethod, visible: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#064E3B]"
                />
                <span>{t.paymentsSystem.visibleLabel}</span>
              </label>
            </div>

            {editingMethod.type !== 'cash' ? (
              <div className="space-y-3 rounded-xl border border-[#E3E6E8] bg-[#F6F7F8]/70 p-4 dark:border-[#232F29] dark:bg-[#0B100E]/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                      {t.paymentsSystem.qrImageSectionLabel}
                    </p>
                    <p className="text-[11px] leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
                      {t.paymentsSystem.qrSparkHelper}
                    </p>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  id="pm-qr-file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={saving || savingQr || compressingQr}
                  onChange={(e) => void handleSelectQrFile(e)}
                  className="sr-only"
                />

                {editorNotice ? (
                  <p
                    role="status"
                    className="rounded-lg border border-[#064E3B]/25 bg-emerald-50 px-3 py-2 text-xs font-medium text-[#064E3B] dark:border-emerald-500/30 dark:bg-emerald-950/35 dark:text-emerald-300"
                  >
                    {editorNotice}
                  </p>
                ) : null}

                {(() => {
                  const savedQr = editingMethod.qrImageUrl ?? '';
                  const activeQr = pendingQrDataUrl ?? (isSafeQrImageSrc(savedQr) ? savedQr : '');
                  const hasSavedQr = isSafeQrImageSrc(savedQr);
                  const isDataUrl = activeQr.startsWith('data:');
                  const sizeKb = pendingQrDataUrl
                    ? Math.max(1, Math.round(pendingQrBytes / 1024))
                    : isDataUrl
                      ? Math.max(1, Math.round(estimateDataUrlBytes(activeQr) / 1024))
                      : null;

                  return (
                    <div className="space-y-3">
                      {activeQr ? (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-xl border border-[#D4D9DC] bg-white p-3.5 dark:border-[#2A3831] dark:bg-[#121916]">
                          <div className="mx-auto sm:mx-0 h-36 w-36 shrink-0 rounded-xl border border-[#E3E6E8] bg-white p-2">
                            <img
                              src={activeQr}
                              alt={t.paymentsSystem.qrPreviewLabel}
                              className="h-full w-full object-contain"
                            />
                          </div>
                          <div className="flex-1 space-y-2.5 text-center sm:text-start">
                            <div className="space-y-1">
                              <p className="text-xs font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                                {t.paymentsSystem.qrPreviewLabel}
                              </p>
                              <p
                                className={[
                                  'text-[11px] font-semibold',
                                  pendingQrDataUrl
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-[#064E3B] dark:text-emerald-400',
                                ].join(' ')}
                              >
                                {pendingQrDataUrl
                                  ? t.paymentsSystem.qrPendingSaveBadge
                                  : isDataUrl
                                    ? t.paymentsSystem.qrSavedBadge
                                    : t.paymentsSystem.qrExternalLinkBadge}
                              </p>
                              {sizeKb !== null ? (
                                <p className="font-mono-tabular text-[11px] text-[#596460] dark:text-[#9CA8A3]" dir="ltr">
                                  {sizeKb} KB
                                </p>
                              ) : null}
                            </div>

                            <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={saving || savingQr || compressingQr}
                                onClick={() => fileInputRef.current?.click()}
                              >
                                <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>
                                  {compressingQr
                                    ? t.paymentsSystem.qrCompressingLabel
                                    : hasSavedQr || pendingQrDataUrl
                                      ? t.paymentsSystem.replaceQrButton
                                      : t.paymentsSystem.uploadQrButton}
                                </span>
                              </Button>

                              {pendingQrDataUrl ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={saving || savingQr || compressingQr}
                                  onClick={() => void handleSaveQrOnly()}
                                >
                                  <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
                                  <span>
                                    {savingQr
                                      ? t.paymentsSystem.savingQrLabel
                                      : t.paymentsSystem.saveQrButton}
                                  </span>
                                </Button>
                              ) : null}

                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={saving || savingQr || compressingQr}
                                onClick={() => void handleDeleteQr()}
                              >
                                <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{t.paymentsSystem.deleteQrButton}</span>
                              </Button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[#D4D9DC] bg-white p-5 text-center dark:border-[#2A3831] dark:bg-[#121916]">
                          <Button
                            type="button"
                            size="sm"
                            disabled={saving || savingQr || compressingQr}
                            onClick={() => fileInputRef.current?.click()}
                          >
                            <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                              {compressingQr
                                ? t.paymentsSystem.qrCompressingLabel
                                : t.paymentsSystem.uploadQrButton}
                            </span>
                          </Button>
                          <p className="text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                            {t.paymentsSystem.imageHelperText}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            ) : null}

            <Field id="pm-instructions" label={t.paymentsSystem.instructionsLabel}>
              <textarea
                id="pm-instructions"
                rows={3}
                value={editingMethod.instructions ?? ''}
                onChange={(e) =>
                  setEditingMethod({ ...editingMethod, instructions: e.target.value })
                }
                placeholder={t.paymentsSystem.instructionsPlaceholder}
                className={inputClassName}
              />
            </Field>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E3E6E8] pt-4 dark:border-[#232F29]">
              <Button
                variant="outline"
                disabled={saving || savingQr || compressingQr}
                onClick={resetEditor}
              >
                {t.paymentsSystem.cancelButton}
              </Button>
              <Button
                disabled={saving || savingQr || compressingQr}
                onClick={() => void handleSaveEditor()}
              >
                {saving || savingQr ? t.common.saving : t.paymentsSystem.saveMethodButton}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {previewOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.paymentsSystem.previewTitle}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-6 backdrop-blur-xs"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E3E6E8] bg-white p-5 sm:p-6 shadow-2xl space-y-4 dark:border-[#232F29] dark:bg-[#121916]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#E3E6E8] pb-3 dark:border-[#232F29]">
              <div>
                <h3 className="text-base font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                  {t.paymentsSystem.previewTitle}
                </h3>
                <p className="text-xs text-[#596460] dark:text-[#9CA8A3]">
                  {t.paymentsSystem.previewSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label={t.paymentsSystem.closeButton}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4D9DC] text-[#3F4A46] hover:bg-[#EFF1F2] dark:border-[#2A3831] dark:text-[#C7D0CC] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <PaymentMethodsShowcase
              methods={draftMethods}
              selectedMethodId={previewSelectedId}
              onSelectMethod={(m) => setPreviewSelectedId(m.id)}
              readOnly
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
