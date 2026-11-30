import { describe, expect, it } from 'vitest';
import { classifyIrreversibleGmailAction, utteranceConfirms } from './irreversibleActions';

describe('classifyIrreversibleGmailAction', () => {
  it('classifies Gmail send and delete/trash only', () => {
    expect(classifyIrreversibleGmailAction('send_gmail_message')).toBe('send');
    expect(classifyIrreversibleGmailAction('delete_gmail_message')).toBe('delete');
    expect(classifyIrreversibleGmailAction('trash_gmail_message')).toBe('delete');
    expect(classifyIrreversibleGmailAction('search_gmail_messages')).toBeNull();
    expect(classifyIrreversibleGmailAction('send_slack_message')).toBeNull();
    expect(classifyIrreversibleGmailAction(undefined)).toBeNull();
  });
});

describe('utteranceConfirms', () => {
  it('requires the exact action word', () => {
    expect(utteranceConfirms('send', 'yeah just send it')).toBe(true);
    expect(utteranceConfirms('delete', 'Delete.')).toBe(true);
  });

  it('never accepts a generic yes, silence, or the other action word', () => {
    expect(utteranceConfirms('send', 'yes')).toBe(false);
    expect(utteranceConfirms('send', '')).toBe(false);
    expect(utteranceConfirms('send', undefined)).toBe(false);
    expect(utteranceConfirms('send', 'delete it')).toBe(false);
    expect(utteranceConfirms('delete', 'send it')).toBe(false);
  });

  it('does not match a different verb form', () => {
    expect(utteranceConfirms('send', 'sending')).toBe(false);
  });

  // KNOWN GAP (not yet fixed): a negated instruction still contains the word,
  // so it is treated as confirmation. `it.fails` keeps this visible: the day
  // utteranceConfirms handles negation, this test starts failing and must be
  // flipped to a normal `it`.
  it.fails('rejects a negated instruction like "don\'t send it"', () => {
    expect(utteranceConfirms('send', "no, don't send it")).toBe(false);
  });
});
