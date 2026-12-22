package com.yelvo.plannu.preferences.internal.services;

import com.yelvo.plannu.preferences.internal.dto.OnboardingRequest;
import com.yelvo.plannu.preferences.internal.dto.OnboardingResponse;
import com.yelvo.plannu.preferences.internal.dto.PreferencesRequest;
import com.yelvo.plannu.preferences.internal.dto.PreferencesResponse;
import com.yelvo.plannu.preferences.internal.repositories.PreferencesRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The preferences of the Configurações screen: port of the old preferences.ts. They belong to the workspace, as the
 * settings of the old per-user database did.
 */
@Service
@Transactional
public class PreferencesService {

	private final PreferencesRepository preferences;

	PreferencesService(PreferencesRepository preferences) {
		this.preferences = preferences;
	}

	/** Unsaved preferences fall back to the defaults. */
	@Transactional(readOnly = true)
	public PreferencesResponse get() {
		return preferences.findFirstBy()
			.map(p -> new PreferencesResponse(p.transactionsOrder, p.dailyBalance))
			.orElse(PreferencesResponse.DEFAULTS);
	}

	public PreferencesResponse save(PreferencesRequest in) {
		preferences.upsert(in.transactionsOrder().name(), in.dailyBalance());
		return get();
	}

	/** A workspace that never saved anything has not started the guide. */
	@Transactional(readOnly = true)
	public OnboardingResponse onboarding() {
		return preferences.findFirstBy().map(p -> new OnboardingResponse(p.onboardingStatus)).orElse(OnboardingResponse.DEFAULTS);
	}

	public OnboardingResponse saveOnboarding(OnboardingRequest in) {
		preferences.upsertOnboarding(in.status().name());
		return onboarding();
	}

}
