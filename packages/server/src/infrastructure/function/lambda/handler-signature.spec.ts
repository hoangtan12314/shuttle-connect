import { handler as auth } from './auth.lambda';
import { handler as court } from './court.lambda';
import { handler as request } from './request.lambda';
import { handler as session } from './session.lambda';
import { handler as user } from './user.lambda';

// The Node.js 24 Lambda runtime refuses a handler that declares three or more parameters, and only
// a deployed function shows it.
describe('Lambda handler signatures', () => {
  it.each(Object.entries({ auth, court, request, session, user }))(
    '%s declares no callback parameter',
    (_name, handler) => {
      expect(handler.length).toBeLessThan(3);
    },
  );
});
