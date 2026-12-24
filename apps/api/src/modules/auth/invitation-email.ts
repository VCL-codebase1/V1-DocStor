import { ConflictException } from '@nestjs/common';

export function emailUnavailable(): never {
  throw new ConflictException({
    code: 'INVITATION_EMAIL_UNAVAILABLE',
    message:
      'This email is already associated with an account or pending invitation. Use a different email.',
  });
}

// Drizzle wraps the database error in cause. Never return SQL, addresses or workspace details.
export function checkInvitationConflict(error: unknown) {
  const db = error as {
    message?: string;
    cause?: { message?: string; constraint?: string };
    constraint?: string;
  };
  const detail = [db?.message, db?.cause?.message, db?.constraint, db?.cause?.constraint].join(' ');
  if (
    /INVITATION_EMAIL_UNAVAILABLE|DUPLICATE_PENDING_INVITATION|invitations_pending_(?:tenant_)?email_uq/.test(
      detail,
    )
  )
    emailUnavailable();
}
