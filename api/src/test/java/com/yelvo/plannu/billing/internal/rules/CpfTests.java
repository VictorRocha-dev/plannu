package com.yelvo.plannu.billing.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class CpfTests {

	@Test
	void acceptsARealCheckDigitPairWithOrWithoutMask() {
		assertThat(Cpf.isValid("529.982.247-25")).isTrue();
		assertThat(Cpf.isValid("52998224725")).isTrue();
		assertThat(Cpf.isValid("111.444.777-35")).isTrue();
	}

	@Test
	void rejectsWrongDigitsRepeatedDigitsAndWrongLengths() {
		assertThat(Cpf.isValid("123.456.789-00")).isFalse();
		assertThat(Cpf.isValid("52998224726")).isFalse();
		assertThat(Cpf.isValid("000.000.000-00")).isFalse();
		assertThat(Cpf.isValid("5299822472")).isFalse();
		assertThat(Cpf.isValid("")).isFalse();
		assertThat(Cpf.isValid(null)).isFalse();
		assertThat(Cpf.digits(null)).isEmpty();
	}

}
