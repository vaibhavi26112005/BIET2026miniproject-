/**
 * Verification tests for BIZCONNECT AI security invariants and input validation rules.
 * Mirrors the Firestore security rule constraints for pre-flight payload verification.
 */

export interface DirtyDozenCheck {
  name: string;
  shouldAllow: boolean;
  actualAllowed: boolean;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const ALLOWED_ROLES = new Set(['business_owner', 'customer', 'investor', 'job_seeker']);

export function validateUserCreatePayload(payload: Record<string, unknown>, authUid: string): boolean {
  const roles = payload['roles'];
  return (
    typeof payload['uid'] === 'string' &&
    payload['uid'] === authUid &&
    payload['status'] === 'active' &&
    payload['activeRole'] !== 'admin' &&
    Array.isArray(roles) &&
    roles.length >= 1 &&
    roles.length <= 4 &&
    roles.every((r) => typeof r === 'string' && ALLOWED_ROLES.has(r))
  );
}

export function validateDocId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 260 && VALID_ID_REGEX.test(id);
}

export function validateReviewId(id: string, targetType: string, targetId: string, uid: string): boolean {
  return id === `${targetType}_${targetId}_${uid}`;
}

export function runSecurityInvariantSuite(): DirtyDozenCheck[] {
  const checks: DirtyDozenCheck[] = [
    {
      name: '1. Self-escalation to admin on signup blocked',
      shouldAllow: false,
      actualAllowed: validateUserCreatePayload({ uid: 'u1', status: 'active', activeRole: 'admin', roles: ['customer'] }, 'u1'),
    },
    {
      name: '2. ID poisoning >260 chars blocked',
      shouldAllow: false,
      actualAllowed: validateDocId('x'.repeat(1500)),
    },
    {
      name: '3. Duplicate random review ID blocked',
      shouldAllow: false,
      actualAllowed: validateReviewId('random_123', 'product', 'p1', 'u1'),
    },
    {
      name: '4. Deterministic review ID allowed',
      shouldAllow: true,
      actualAllowed: validateReviewId('product_p1_u1', 'product', 'p1', 'u1'),
    },
  ];
  return checks;
}
