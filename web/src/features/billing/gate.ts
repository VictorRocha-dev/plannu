// Where an account that never paid may go. Everything else sends it to /assinatura, which has no app menu.

const OPEN = [/^\/assinatura(\/|$)/, /^\/precos\/?$/, /^\/docs(\/|$)/, /^\/termos\/?$/, /^\/privacidade\/?$/, /^\/login(\/|$)/, /^\/criar-conta\/?$/, /^\/conta\/?$/, /^\/api(\/|$)/];

/** Whether an account without a subscription may open this path (the subscription page, the public pages, its own account). */
export const openWithoutSubscription = (pathname: string): boolean => OPEN.some((pattern) => pattern.test(pathname));

/** Whether the account is still locked on the subscription page: it has never paid and nothing frees it (no courtesy). */
export const lockedOnSubscription = (overview: { status: string } | null | undefined): boolean => overview?.status === "none";
