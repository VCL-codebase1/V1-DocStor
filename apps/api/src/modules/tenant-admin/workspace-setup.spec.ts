import { buildOnboardingChecklist } from './workspace-setup.js';
const full = {
  settingsReviewedAt: new Date(),
  totalCompanies: 1,
  totalDepartments: 1,
  totalBranches: 1,
  customRoles: 1,
  totalInvitations: 1,
  activeMembers: 2,
  totalLibraries: 1,
};
describe('Workspace setup policy', () => {
  it('keeps the nine existing milestones including the library', () => {
    expect(buildOnboardingChecklist(full)).toMatchObject({
      completedCount: 9,
      totalActionableCount: 9,
      percentComplete: 100,
    });
  });
  it('requires all applicable initial milestones independently', () => {
    for (const patch of [
      { settingsReviewedAt: null },
      { totalCompanies: 0 },
      { totalDepartments: 0 },
      { totalBranches: 0 },
      { customRoles: 0 },
      { totalInvitations: 0 },
      { activeMembers: 1 },
      { totalLibraries: 0 },
    ]) {
      expect(buildOnboardingChecklist({ ...full, ...patch })).toMatchObject({
        completedCount: 8,
        totalActionableCount: 9,
        percentComplete: 89,
      });
    }
  });
});
