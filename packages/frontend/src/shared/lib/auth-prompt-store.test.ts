import { beforeEach, describe, expect, it } from 'vitest';
import { useAuthPromptStore } from './auth-prompt-store';

describe('useAuthPromptStore', () => {
  beforeEach(() => {
    useAuthPromptStore.setState({ isOpen: false, redirect: null });
  });

  it('remembers the page the visitor wanted', () => {
    useAuthPromptStore.getState().open('/activity?tab=hosted');

    expect(useAuthPromptStore.getState()).toMatchObject({
      isOpen: true,
      redirect: '/activity?tab=hosted',
    });
  });

  it('forgets an earlier page when opened without one', () => {
    useAuthPromptStore.getState().open('/activity');
    useAuthPromptStore.getState().close();
    useAuthPromptStore.getState().open();

    expect(useAuthPromptStore.getState().redirect).toBeNull();
  });
});
