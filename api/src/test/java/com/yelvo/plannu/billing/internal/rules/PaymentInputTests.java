package com.yelvo.plannu.billing.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.internal.dto.SubscribeRequest;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.YearMonth;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * What the payment screen sends is checked field by field, and the messages say which field is wrong without repeating it.
 */
class PaymentInputTests {

	private static final YearMonth NOW = YearMonth.of(2026, 12);

	private static SubscribeRequest.Holder holder() {
		return new SubscribeRequest.Holder("Maria Teste", "529.982.247-25", "(11) 98765-4321", "01310-100", "150");
	}

	private static SubscribeRequest.Card card() {
		return new SubscribeRequest.Card("MARIA TESTE", "4444 4444 4444 4444", "12", "2030", "123");
	}

	private static List<String> fieldsOf(PaymentMethod method, SubscribeRequest.Holder holder, SubscribeRequest.Card card) {
		try {
			PaymentInput.check(method, holder, card, true, "m@example.com", NOW);
			return List.of();
		}
		catch (ProblemException e) {
			@SuppressWarnings("unchecked")
			List<com.yelvo.plannu.shared.web.FieldProblem> errors = (List<com.yelvo.plannu.shared.web.FieldProblem>) e.getBody().getProperties().get("errors");
			return errors.stream().map(error -> error.field()).toList();
		}
	}

	@Test
	void aGoodCardIsCleanedUpForAsaas() {
		PaymentInput.Checked checked = PaymentInput.check(PaymentMethod.CREDIT_CARD, holder(), card(), true, "m@example.com", NOW);

		assertThat(checked.card().number()).isEqualTo("4444444444444444");
		assertThat(checked.card().expiryYear()).isEqualTo("2030");
		assertThat(checked.holder().phone()).isEqualTo("11987654321");
		assertThat(checked.holder().postalCode()).isEqualTo("01310100");
		assertThat(checked.holder().cpfCnpj()).isEqualTo("52998224725");
		assertThat(checked.toString()).doesNotContain("4444").doesNotContain("52998224725");
	}

	@Test
	void aTwoDigitYearAndASingleDigitMonthAreUnderstood() {
		PaymentInput.Checked checked = PaymentInput.check(PaymentMethod.CREDIT_CARD, holder(),
			new SubscribeRequest.Card("MARIA", "4444444444444444", "3", "29", "1234"), true, "m@example.com", NOW);

		assertThat(checked.card().expiryMonth()).isEqualTo("03");
		assertThat(checked.card().expiryYear()).isEqualTo("2029");
		assertThat(checked.card().cvv()).isEqualTo("1234");
	}

	@Test
	void pixAndBoletoNeedOnlyTheNameAndAValidCpfWhenAsked() {
		assertThat(fieldsOf(PaymentMethod.PIX, holder(), null)).isEmpty();
		assertThat(fieldsOf(PaymentMethod.PIX, new SubscribeRequest.Holder("  ", "123", null, null, null), null))
			.containsExactly("holder.name", "holder.cpf");
		assertThat(fieldsOf(PaymentMethod.BOLETO, new SubscribeRequest.Holder("x".repeat(101), "529.982.247-25", null, null, null), null))
			.containsExactly("holder.name");
		assertThat(fieldsOf(PaymentMethod.PIX, null, null)).containsExactly("holder.name", "holder.cpf");
		// When Asaas already has the CPF it is not asked again, but a CPF that is sent must still be valid.
		assertThat(PaymentInput.check(PaymentMethod.PIX, new SubscribeRequest.Holder("Maria", null, null, null, null), null, false, "m@example.com", NOW))
			.isNotNull();
		assertThatThrownBy(() -> PaymentInput.check(PaymentMethod.PIX, new SubscribeRequest.Holder("Maria", "111", null, null, null), null, false,
			"m@example.com", NOW)).isInstanceOf(ProblemException.class);
	}

	@Test
	void everyWrongCardFieldIsNamed() {
		assertThat(fieldsOf(PaymentMethod.CREDIT_CARD, new SubscribeRequest.Holder("Maria", "529.982.247-25", "123", "123", "x".repeat(11)), card()))
			.containsExactly("holder.phone", "holder.postalCode", "holder.addressNumber");
		assertThat(fieldsOf(PaymentMethod.CREDIT_CARD, new SubscribeRequest.Holder("Maria", "529.982.247-25", "1198765432100", "01310100", " "), card()))
			.containsExactly("holder.phone", "holder.addressNumber");
		assertThat(fieldsOf(PaymentMethod.CREDIT_CARD, holder(), null)).containsExactly("card");
		assertThat(fieldsOf(PaymentMethod.CREDIT_CARD, holder(), new SubscribeRequest.Card(null, "4444", "12", "2030", "12")))
			.containsExactly("card.holderName", "card.number", "card.cvv");
		assertThat(fieldsOf(PaymentMethod.CREDIT_CARD, holder(), new SubscribeRequest.Card("M".repeat(101), "4".repeat(20), "12", "2030", "12345")))
			.containsExactly("card.holderName", "card.number", "card.cvv");
	}

	@Test
	void aCardDateThatIsPastOrNotADateIsRefused() {
		for (String[] date : new String[][] { { "11", "2026" }, { "13", "2030" }, { "0", "2030" }, { "", "2030" }, { "12", "203" }, { "123", "2030" }, { "12", "" } }) {
			assertThat(fieldsOf(PaymentMethod.CREDIT_CARD, holder(), new SubscribeRequest.Card("MARIA", "4444444444444444", date[0], date[1], "123")))
				.as(String.join("/", date)).containsExactly("card.expiryMonth");
		}
		assertThat(fieldsOf(PaymentMethod.CREDIT_CARD, holder(), new SubscribeRequest.Card("MARIA", "4444444444444444", "12", "2026", "123"))).isEmpty();
	}

}
