import "server-only";
import { notFound, redirect } from "next/navigation";
import { ApiError } from "../api-client";

/**
 * The frame of a page (or layout) that reads from the Spring API. What the API answers becomes what the app already does:
 * 401 sends to the login (as `pageUser` does), 404 is the not-found page. Anything else, such as the API being down, is
 * thrown on, so Next shows the app's error boundary (app/error.tsx) instead of a blank screen.
 */
export function withApi<Args extends unknown[], Result>(page: (...args: Args) => Promise<Result>): (...args: Args) => Promise<Result> {
  return async (...args) => {
    try {
      return await page(...args);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) redirect("/login");
        // An account waiting for its deletion: the API refuses everything but its own page and the export.
        if (error.status === 403 && error.extensions.code === "account_deletion_scheduled") redirect("/conta/exclusao");
        if (error.status === 404) notFound();
      }
      throw error;
    }
  };
}
