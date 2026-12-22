// Where an account that never paid may go. Everything else sends it to /assinatura, which has no app menu.

const OPEN = [/^\/assinatura(\/|$)/, /^\/precos\/?$/, /^\/termos\/?$/, /^\/privacidade\/?$/, /^\/login(\/|$)/, /^\/criar-conta\/?$/, /^\/conta\/?$/, /^\/api(\/|$)/];

/** Whether an account without a subscription may open this path (the subscription page, the public pages, its own account). */
export const openWithoutSubscription = (pathname: string): boolean => OPEN.some((pattern) => pattern.test(pathname));
