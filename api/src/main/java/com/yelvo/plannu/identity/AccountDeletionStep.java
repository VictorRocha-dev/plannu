package com.yelvo.plannu.identity;

/**
 * What a module does for one person who deletes the account, whatever happens to the workspaces (a workspace shared with
 * others stays; the person's own records in it do not). Implemented by the module that owns the thing, so identity never
 * depends on it. Every method is idempotent: the job repeats it after a crash or a failure.
 */
public interface AccountDeletionStep {

	/**
	 * Stops whatever outside our database keeps acting for the person, such as a subscription that would charge again. Runs
	 * when the deletion is requested (an exception refuses the request: nothing is scheduled) and again before the data goes.
	 */
	void stopOutsideActivity(UserRef user);

	/**
	 * Removes the person's own records, keeping only what the law requires and stripped of who it belongs to. Runs after the
	 * waiting period, before the workspaces are erased.
	 */
	default void closeRecords(UserRef user) {
	}

}
