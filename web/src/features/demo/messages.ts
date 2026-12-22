// What the live demo says when it refuses a change. Shared by the server (the action answers it) and the screen (which
// turns it into the invitation), so there is no file here that imports the server.

/** `code` of the problem the API answers (402) when the demo account is asked to change anything. */
export const DEMO_READ_ONLY_CODE = "demo_read_only";

/** What the person reads, in the inline error of a form that was asked to save and in the API's own answer. */
export const DEMO_READ_ONLY_MESSAGE = "Esta é uma demonstração. Nada é salvo.";
