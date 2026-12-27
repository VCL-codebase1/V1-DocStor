'use client';

import { App, Form } from 'antd';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { WizardModal, WizardReviewGrid } from '@/components/shared/wizard-modal';
import { WizardOrgStep } from '@/components/tenant/invitations/wizard-org-step';
import { WizardOutcomeModal } from '@/components/tenant/invitations/wizard-outcome-modal';
import { WizardRolesStep } from '@/components/tenant/invitations/wizard-roles-step';
import {
  WizardUserStep,
  type WizardUserFormValues,
} from '@/components/tenant/invitations/wizard-user-step';
import { useEmployeeInvitationWizard } from '@/hooks/tenant/use-employee-invitation-wizard';

interface EmployeeInvitationWizardProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function EmployeeInvitationWizard(props: EmployeeInvitationWizardProps) {
  if (!props.open) return null;
  return <EmployeeInvitationWizardContent {...props} />;
}

function InvitationWizardModal({
  open,
  vm,
  onCancel,
}: {
  open: boolean;
  vm: ReturnType<typeof useEmployeeInvitationWizard>;
  onCancel: () => void;
}) {
  const [userForm] = Form.useForm<WizardUserFormValues>();

  const handleValidateStep = async (currentIndex: number): Promise<boolean> => {
    if (currentIndex === 0) {
      try {
        const vals = await userForm.validateFields();
        vm.setDisplayName(vals.displayName.trim());
        vm.setEmail(vals.email.trim().toLowerCase());
        vm.setMembershipType(vals.membershipType);
        vm.setInviteMessage(vals.message?.trim() ?? '');
        return true;
      } catch {
        return false;
      }
    }
    return vm.validateDraftStep(currentIndex);
  };

  const steps = [
    {
      key: 'user',
      title: 'Invite user',
      subtitle: 'Enter identity details and membership classification for the invited user.',
      content: (
        <WizardUserStep
          form={userForm}
          onChange={(all) => {
            if (all.displayName !== undefined) vm.setDisplayName(all.displayName);
            if (all.email !== undefined) vm.setEmail(all.email);
            if (all.membershipType !== undefined) vm.setMembershipType(all.membershipType);
          }}
        />
      ),
    },
    {
      key: 'org',
      title: 'Organisation assignment',
      subtitle: 'Optionally assign the user to one or more companies and departments.',
      content: (
        <WizardOrgStep
          groupIds={vm.groupDepartmentIds}
          setGroupIds={vm.setGroupDepartmentIds}
          drafts={vm.companyDrafts}
          companies={vm.companies}
          departments={vm.departments}
          setDrafts={vm.setCompanyDrafts}
        />
      ),
    },
    {
      key: 'roles',
      title: 'Role & scope assignment',
      subtitle: 'Assign one or more roles strictly within your own delegation authority.',
      content: (
        <WizardRolesStep
          drafts={vm.roleDrafts}
          roles={vm.roles}
          roleMap={vm.roleMap}
          companies={vm.companies}
          departments={vm.departments}
          setDrafts={vm.setRoleDrafts}
        />
      ),
    },
    {
      key: 'review',
      title: 'Review & confirm',
      subtitle:
        'Verify the recipient identity, organisational scope, and assigned roles before sending.',
      warningText:
        'Single-use activation links are verified server-side. Users receiving privileged permissions will be required to enrol TOTP MFA on first sign-in.',
      content: (
        <WizardReviewGrid
          fields={[
            { label: 'Full name', value: vm.displayName || '—' },
            { label: 'Work email', value: vm.email || '—' },
            { label: 'Membership type', value: vm.membershipType.replace(/_/g, ' ') },
            { label: 'Organisation scope', value: vm.orgSummary },
            { label: 'Role assignments', value: vm.roleSummary || '—' },
            { label: 'Delivery channel', value: 'Branded Docstor Email (Resend)' },
          ]}
        />
      ),
    },
  ];

  return (
    <WizardModal
      open={open}
      title="Invite employee"
      steps={steps}
      currentStep={vm.step}
      onStepChange={vm.setStep}
      onCancel={onCancel}
      onValidateStep={handleValidateStep}
      onSubmit={vm.submitInvitation}
      submitting={vm.inviteMutation.isPending}
      submitLabel="Send invitation"
      confirmationText="I confirm this user is authorised to join the tenant with the selected roles and scopes."
      confirmed={vm.confirmed}
      onConfirmedChange={vm.setConfirmed}
      width={640}
    />
  );
}

function EmployeeInvitationWizardContent({
  open,
  onClose,
  onSuccess,
}: EmployeeInvitationWizardProps) {
  const { message } = App.useApp();
  const vm = useEmployeeInvitationWizard(open, onClose, onSuccess);

  return (
    <>
      {vm.outcome === null ? (
        <InvitationWizardModal open={open} vm={vm} onCancel={vm.handleClose} />
      ) : null}

      <WizardOutcomeModal
        open={open}
        email={vm.email}
        outcome={vm.outcome}
        onClose={vm.handleClose}
      />

      <StepUpMfaModal
        open={vm.stepUpOpen}
        onCancel={() => vm.setStepUpOpen(false)}
        onVerified={() => {
          vm.setStepUpOpen(false);
          message.success('Identity verified. Please retry sending the invitation.');
        }}
      />
    </>
  );
}
