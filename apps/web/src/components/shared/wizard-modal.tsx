'use client';

import type { ReactNode } from 'react';
import { Button, Checkbox, Modal } from 'antd';
import { ExclamationCircleFilled } from '@ant-design/icons';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

export interface WizardStepConfig {
  key: string;
  title: string;
  subtitle?: string;
  warningText?: string;
  content: ReactNode;
}

export interface WizardSummaryField {
  label: string;
  value: string;
  secondaryValue?: string;
}

export interface WizardModalProps {
  open: boolean;
  title: string;
  steps: WizardStepConfig[];
  currentStep: number;
  onStepChange: (nextStep: number) => void;
  onCancel: () => void;
  onSubmit: () => Promise<void> | void;
  onValidateStep?: (stepIndex: number) => Promise<boolean> | boolean;
  submitting?: boolean;
  submitLabel?: string;
  continueLabel?: string;
  confirmationText?: string;
  confirmed?: boolean;
  onConfirmedChange?: (checked: boolean) => void;
  width?: number;
}

/**
 * Multi-step centered modal with thin linear progress bar, optional Sunset Yellow
 * advisory callout, two-column review summary layout, and confirmation checkbox.
 */
export function WizardModal({
  open,
  title,
  steps,
  currentStep,
  onStepChange,
  onCancel,
  onSubmit,
  onValidateStep,
  submitting = false,
  submitLabel = 'Submit',
  continueLabel = 'Continue',
  confirmationText,
  confirmed = false,
  onConfirmedChange,
  width = 580,
}: WizardModalProps) {
  const safeIndex = Math.max(0, Math.min(currentStep, steps.length - 1));
  const step = steps[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === steps.length - 1;
  const progressPercent =
    steps.length > 0 ? Math.round(((safeIndex + 1) / steps.length) * 100) : 100;

  const handleNext = async () => {
    if (onValidateStep) {
      const valid = await onValidateStep(safeIndex);
      if (!valid) {
        return;
      }
    }
    if (isLast) {
      await onSubmit();
    } else {
      onStepChange(safeIndex + 1);
    }
  };

  const handleBack = () => {
    if (!isFirst) {
      onStepChange(safeIndex - 1);
    }
  };

  const submitDisabled = isLast && Boolean(confirmationText) && !confirmed;

  return (
    <Modal
      open={open}
      onCancel={submitting ? undefined : onCancel}
      footer={null}
      width={width}
      centered
      destroyOnHidden
      closable={!submitting}
      mask={{ closable: false }}
      keyboard={false}
      styles={{
        body: { padding: '24px 24px 20px' },
      }}
    >
      <div className="space-y-4">
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="m-0 text-[20px] font-bold tracking-[-0.02em] text-[#29251F]">
              {step?.title ?? title}
            </h2>
            <span className="shrink-0 text-[12px] font-medium text-[#5F5F5F]">
              Step {safeIndex + 1} of {steps.length}
            </span>
          </div>

          {/* Thin linear step-progress bar matching designer multi-step modal pattern */}
          <div
            className="mt-3 h-0.75 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: UI_COLORS.trackBg }}
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${progressPercent}%`,
                backgroundColor: BRAND_COLORS.brownPrimary,
              }}
            />
          </div>

          {step?.subtitle ? (
            <p className="mt-3 mb-0 text-[13px] leading-relaxed text-[#5F5F5F]">{step.subtitle}</p>
          ) : null}
        </div>

        {step?.warningText ? (
          <div
            className="flex items-start gap-2.5 rounded-xl px-4 py-3 text-[13px] leading-relaxed"
            style={{
              backgroundColor: BRAND_COLORS.sunsetYellowSoft,
              border: `1px solid ${BRAND_COLORS.sunsetYellow}`,
              color: BRAND_COLORS.sunsetYellowInk,
            }}
          >
            <ExclamationCircleFilled
              className="mt-0.5 shrink-0 text-[15px]"
              style={{ color: BRAND_COLORS.brownPrimary }}
            />
            <span>{step.warningText}</span>
          </div>
        ) : null}

        <div className="max-h-[60vh] overflow-y-auto pr-1">
          {steps.map((s, idx) => (
            <div key={s.key} className={idx === safeIndex ? 'block' : 'hidden'}>
              {s.content}
            </div>
          ))}
        </div>

        {isLast && confirmationText && onConfirmedChange ? (
          <div className="pt-1">
            <Checkbox
              checked={confirmed}
              onChange={(e) => onConfirmedChange(e.target.checked)}
              className="text-[13px] text-[#29251F]"
            >
              <span className="text-[13px] text-[#5F5F5F]">{confirmationText}</span>
            </Checkbox>
          </div>
        ) : null}

        <div
          className="flex items-center justify-between gap-3 border-t pt-4"
          style={{ borderColor: UI_COLORS.border }}
        >
          <div>
            {!isFirst ? (
              <Button onClick={handleBack} disabled={submitting} size="large">
                Back
              </Button>
            ) : (
              <span />
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <Button onClick={onCancel} disabled={submitting} size="large">
              Cancel
            </Button>
            <Button
              type="primary"
              size="large"
              loading={submitting}
              disabled={submitDisabled}
              onClick={() => void handleNext()}
              style={{
                backgroundColor: BRAND_COLORS.brownPrimary,
                borderColor: BRAND_COLORS.brownPrimary,
              }}
            >
              {isLast ? submitLabel : continueLabel}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Two-column clean summary grid used inside the final Review & Send step of WizardModal. */
export function WizardReviewGrid({ fields }: { fields: WizardSummaryField[] }) {
  return (
    <div
      className="grid grid-cols-1 gap-x-6 gap-y-4 rounded-xl border p-4 sm:grid-cols-2"
      style={{
        backgroundColor: UI_COLORS.surfaceWarm,
        borderColor: UI_COLORS.border,
      }}
    >
      {fields.map((field) => (
        <div key={field.label}>
          <div className="text-[12px] font-medium text-[#5F5F5F]">{field.label}</div>
          <div className="mt-0.5 text-[14px] font-semibold text-[#29251F] wrap-break-word">
            {field.value}
          </div>
          {field.secondaryValue ? (
            <div className="text-[12px] text-[#5F5F5F] break-all">{field.secondaryValue}</div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
