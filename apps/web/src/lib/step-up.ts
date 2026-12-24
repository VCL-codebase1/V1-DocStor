type Verify = (originalToken: string) => Promise<string | null>;
let verify: Verify | undefined;

export function registerStepUp(handler: Verify) {
  verify = handler;
  return () => {
    if (verify === handler) verify = undefined;
  };
}

async function needsVerification(response: Response) {
  if (response.status !== 403) return false;
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  return (
    typeof body === 'object' &&
    body !== null &&
    'code' in body &&
    (body.code === 'STEP_UP_MFA_REQUIRED' || body.code === 'MFA_VERIFICATION_REQUIRED')
  );
}

// Only replay a serialized application mutation that the API explicitly refused
// before execution. Never retry an ambiguous transport failure or file stream.
export async function fetchWithStepUp(
  url: string,
  token: string,
  init: RequestInit,
  interrupted: (message: string) => Error,
): Promise<Response> {
  const route = typeof window === 'undefined' ? undefined : window.location.href;
  const response = await fetch(url, init);
  if (
    !route ||
    !verify ||
    !['POST', 'PATCH', 'DELETE'].includes(init.method ?? '') ||
    (init.body != null && typeof init.body !== 'string') ||
    new URL(url, route).pathname.includes('/auth/') ||
    !(await needsVerification(response))
  )
    return response;

  const stillHere = () => !init.signal?.aborted && window.location.href === route;
  const freshToken = stillHere() && (await verify(token));
  if (!freshToken || !stillHere()) {
    throw interrupted('Verification was interrupted. Your changes have not been submitted.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${freshToken}`);
  const retry = await fetch(url, { ...init, headers });
  if (await needsVerification(retry)) {
    throw interrupted('Fresh verification is still required. Please submit again.');
  }
  return retry;
}
