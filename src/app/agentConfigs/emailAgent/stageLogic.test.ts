import { describe, expect, it } from 'vitest';
import { ONBOARDING_STAGE } from '@/app/types/onboarding';
import { ACTING_UNLOCK_USES, RESPONDING_UNLOCK_USES, computeAdvancedStage } from './stageAdvancement';
import { getEmailStagePermissions } from './stagePermissions';

describe('getEmailStagePermissions', () => {
  it('never allows send or delete before the Acting stage', () => {
    for (const stage of [ONBOARDING_STAGE.Setup, ONBOARDING_STAGE.Priorities, ONBOARDING_STAGE.Listening, ONBOARDING_STAGE.Responding]) {
      const p = getEmailStagePermissions(stage);
      expect(p.send).toBe(false);
      expect(p.delete).toBe(false);
    }
    expect(getEmailStagePermissions(ONBOARDING_STAGE.Acting)).toMatchObject({ send: true, delete: true });
  });

  it('unlocks drafting at Responding and reading at Listening', () => {
    expect(getEmailStagePermissions(ONBOARDING_STAGE.Priorities).read).toBe(false);
    expect(getEmailStagePermissions(ONBOARDING_STAGE.Listening)).toMatchObject({ read: true, draftReply: false });
    expect(getEmailStagePermissions(ONBOARDING_STAGE.Responding).draftReply).toBe(true);
  });
});

describe('computeAdvancedStage', () => {
  const listeningDone = {
    'email.summarize': RESPONDING_UNLOCK_USES,
    'email.mark_read': RESPONDING_UNLOCK_USES,
    'email.archive': RESPONDING_UNLOCK_USES,
  };

  it('advances Listening -> Responding only when every prerequisite is met', () => {
    expect(computeAdvancedStage(ONBOARDING_STAGE.Listening, listeningDone)).toBe(ONBOARDING_STAGE.Responding);
    expect(
      computeAdvancedStage(ONBOARDING_STAGE.Listening, { ...listeningDone, 'email.archive': RESPONDING_UNLOCK_USES - 1 }),
    ).toBe(ONBOARDING_STAGE.Listening);
  });

  it('advances at most one stage per call', () => {
    expect(
      computeAdvancedStage(ONBOARDING_STAGE.Listening, { ...listeningDone, 'email.draft': ACTING_UNLOCK_USES }),
    ).toBe(ONBOARDING_STAGE.Responding);
  });

  it('advances Responding -> Acting on enough drafts, and never past Acting', () => {
    expect(computeAdvancedStage(ONBOARDING_STAGE.Responding, { 'email.draft': ACTING_UNLOCK_USES })).toBe(ONBOARDING_STAGE.Acting);
    expect(computeAdvancedStage(ONBOARDING_STAGE.Acting, { 'email.draft': 99 })).toBe(ONBOARDING_STAGE.Acting);
  });
});
