import { beforeEach, describe, expect, it } from 'vitest';
import { usePendingEmailStore } from './pending-email-store';

describe('usePendingEmailStore', () => {
  beforeEach(() => {
    usePendingEmailStore.getState().setEmail(null);
  });

  it('is an ordinary sign-up unless told otherwise', () => {
    usePendingEmailStore.getState().setEmail('an@example.com');

    expect(usePendingEmailStore.getState()).toMatchObject({
      email: 'an@example.com',
      resumed: false,
    });
  });

  it('marks an unfinished account, and clears the mark with the email', () => {
    usePendingEmailStore.getState().setEmail('an@example.com', true);
    expect(usePendingEmailStore.getState().resumed).toBe(true);

    usePendingEmailStore.getState().setEmail(null);
    expect(usePendingEmailStore.getState()).toMatchObject({
      email: null,
      resumed: false,
    });
  });
});
