package com.yelvo.plannu.identity.internal.mail;

import com.yelvo.plannu.identity.internal.entities.AccountMail;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.springframework.web.util.HtmlUtils;

/**
 * The words and the look of the account e-mails (pt-BR, HTML and text). The look follows the login link e-mail (auth-theme): the
 * navy header, the white card, the orange button. Rules kept here: no money, plan or figure of any kind; no tracking (the button is
 * the plain address of the app); no remote image unless a logo address is configured.
 */
public final class AccountMailTemplates {

	private static final ZoneId BRASILIA = ZoneId.of("America/Sao_Paulo");
	private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d 'de' MMMM 'de' uuuu", Locale.forLanguageTag("pt-BR"));

	private AccountMailTemplates() {
	}

	/** The words of one e-mail, before they go into the layout. */
	private record Words(String subject, String title, List<String> paragraphs, String button, String note) {
	}

	public static RenderedMail render(AccountMail mail, String appUrl, String logoUrl) {
		Words words = words(mail);
		String greeting = greeting(mail.name());
		List<String> paragraphs = new ArrayList<>();
		paragraphs.add(greeting);
		paragraphs.addAll(words.paragraphs());
		return new RenderedMail(words.subject(), html(words, paragraphs, appUrl, logoUrl), text(words, paragraphs, appUrl));
	}

	/** The day the data goes, in Brasília time, like "29 de dezembro de 2026". */
	public static String day(java.time.Instant instant) {
		return DAY.format(instant.atZone(BRASILIA));
	}

	private static Words words(AccountMail mail) {
		return switch (mail.kind()) {
			case WELCOME -> new Words("Bem-vindo ao Plannu", "Sua conta está pronta",
				List.of("Sua conta no Plannu foi criada. Comece cadastrando de onde vem e para onde vai o seu dinheiro.",
					"Seu nome e as outras opções ficam em Configurações."),
				"Abrir o Plannu", "Se você não criou esta conta, entre nela e use Configurações, Excluir minha conta.");
			case DELETION_SCHEDULED -> {
				String day = day(mail.date());
				yield new Words("Sua conta do Plannu será excluída em " + day, "Exclusão da conta agendada",
					List.of("Você pediu para excluir sua conta. Seus dados ficam guardados até " + day + " e depois são apagados de vez.",
						"Mudou de ideia? Entre no Plannu e use Voltar atrás: tudo continua como estava.",
						"Quer levar seus dados? Na mesma tela você baixa uma cópia antes dessa data.",
						"Sua assinatura foi cancelada agora, e o que você já pagou vale até o fim do período. Depois da exclusão só "
							+ "ficam os registros de cobrança que a lei manda guardar, sem o seu nome nem o seu e-mail."),
					"Voltar atrás", "Se não foi você, entre agora e use Voltar atrás.");
			}
			case RESTORED -> new Words("Sua conta do Plannu voltou ao normal", "Que bom que você ficou",
				List.of("A exclusão foi cancelada e seus dados continuam todos aqui.",
					"A assinatura tinha sido cancelada quando você pediu a exclusão e não volta sozinha. O que você já pagou vale até o fim "
						+ "do período; para continuar depois, assine de novo em Configurações."),
				"Abrir o Plannu", "Se não foi você quem voltou atrás, entre e confira sua conta.");
			case DELETED -> new Words("Sua conta do Plannu foi excluída", "Sua conta foi excluída",
				List.of("Seus dados e o seu acesso foram apagados. Só ficam os registros de cobrança que a lei manda guardar, sem o seu "
					+ "nome nem o seu e-mail.",
					"Se foi um engano, não há como recuperar os dados, mas você pode criar uma conta nova quando quiser."),
				"Criar uma nova conta", "Este é o último e-mail que enviamos sobre a sua conta.");
		};
	}

	/** Only what is special in HTML is escaped; accents stay as they are (the page says UTF-8). */
	private static String escape(String text) {
		return HtmlUtils.htmlEscape(text, "UTF-8");
	}

	private static String greeting(String name) {
		String first = name == null ? "" : name.strip().split("\\s+")[0];
		return first.isEmpty() ? "Olá," : "Olá, " + first + ".";
	}

	private static String text(Words words, List<String> paragraphs, String appUrl) {
		StringBuilder out = new StringBuilder(words.title()).append("\n\n");
		for (String paragraph : paragraphs) {
			out.append(paragraph).append("\n\n");
		}
		out.append(words.button()).append(":\n").append(appUrl).append("\n\n").append(words.note()).append("\n\nPlannu, um produto Yelvo\n");
		return out.toString();
	}

	private static String html(Words words, List<String> paragraphs, String appUrl, String logoUrl) {
		String font = "font-family:'Segoe UI',Helvetica,Arial,sans-serif;";
		String header = logoUrl == null || logoUrl.isBlank()
			? "<span style=\"" + font + "font-size:24px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;\">Plannu</span>"
			: "<img src=\"" + escape(logoUrl) + "\" alt=\"Plannu\" width=\"168\" height=\"54\" style=\"display:block;border:0;width:168px;height:auto;"
				+ font + "font-size:24px;font-weight:700;color:#ffffff;\">";
		StringBuilder body = new StringBuilder();
		body.append("<h1 style=\"margin:0 0 12px;font-size:26px;line-height:32px;font-weight:700;letter-spacing:-0.3px;color:#101e4c;text-align:center;\">")
			.append(escape(words.title())).append("</h1>\n");
		for (String paragraph : paragraphs) {
			body.append("<p style=\"margin:0 0 16px;font-size:16px;line-height:25px;color:#4a5475;text-align:center;\">")
				.append(escape(paragraph)).append("</p>\n");
		}
		String url = escape(appUrl);
		body.append("<table role=\"presentation\" align=\"center\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin:12px auto 28px;\"><tr>")
			.append("<td align=\"center\" bgcolor=\"#c2410c\" style=\"background-color:#c2410c;border-radius:12px;\">")
			.append("<a href=\"").append(url).append("\" target=\"_blank\" style=\"display:inline-block;padding:16px 44px;").append(font)
			.append("font-size:17px;line-height:22px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;\">")
			.append(escape(words.button())).append("</a></td></tr></table>\n")
			.append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td style=\"border-top:1px solid #e6e8ef;font-size:0;line-height:0;height:1px;\">&nbsp;</td></tr></table>\n")
			.append("<p style=\"margin:20px 0 0;font-size:13px;line-height:20px;color:#667091;text-align:center;\">")
			.append(escape(words.note())).append("</p>\n");
		return "<!DOCTYPE html>\n<html lang=\"pt-BR\" xmlns=\"http://www.w3.org/1999/xhtml\">\n<head>\n<meta charset=\"utf-8\">\n"
			+ "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<meta name=\"color-scheme\" content=\"light\">\n"
			+ "<title>" + escape(words.subject()) + "</title>\n</head>\n"
			+ "<body style=\"margin:0;padding:0;background-color:#f6f7fa;\">\n"
			+ "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"background-color:#f6f7fa;\"><tr>"
			+ "<td align=\"center\" style=\"padding:32px 16px;\">\n"
			+ "<table role=\"presentation\" width=\"520\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"width:100%;max-width:520px;\">\n"
			+ "<tr><td align=\"center\" bgcolor=\"#101e4c\" style=\"background-color:#101e4c;border-radius:20px 20px 0 0;padding:28px 32px;\">"
			+ header + "</td></tr>\n"
			+ "<tr><td bgcolor=\"#ffffff\" style=\"background-color:#ffffff;border:1px solid #e6e8ef;border-top:0;border-radius:0 0 20px 20px;padding:36px 32px 32px;"
			+ font + "color:#101e4c;\">\n" + body + "</td></tr>\n"
			+ "<tr><td align=\"center\" style=\"padding:20px 16px 0;" + font + "font-size:12px;line-height:18px;color:#667091;\">Plannu, um produto Yelvo</td></tr>\n"
			+ "</table>\n</td></tr></table>\n</body>\n</html>\n";
	}

}
