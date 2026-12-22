// What the person reads when the API refuses a change because the plan is not active. Shared by the server (the action answers it)
// and the screen (which turns it into one friendly dialog), so there is no file here that imports the server.

/** The inline error of a form that was asked to save, and the API's own answer (402 subscription_required). */
export const SUBSCRIPTION_REQUIRED_MESSAGE = "Sua assinatura venceu. Assine para continuar editando.";
