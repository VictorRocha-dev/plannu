<#import "template.ftl" as layout>
<@layout.emailLayout>
  <h1 style="margin:0 0 12px;font-size:26px;line-height:32px;font-weight:700;letter-spacing:-0.3px;color:#101e4c;text-align:center;">${msg("magicLinkTitle")}</h1>
  <p style="margin:0 0 28px;font-size:16px;line-height:25px;color:#4a5475;text-align:center;">${msg("magicLinkIntro")}</p>
  <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 28px;">
    <tr>
      <td align="center" bgcolor="#c2410c" style="background-color:#c2410c;border-radius:12px;">
        <a href="${magicLink}" target="_blank" style="display:inline-block;padding:16px 44px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:17px;line-height:22px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">${msg("magicLinkButton")}</a>
      </td>
    </tr>
  </table>
  <p style="margin:0 0 28px;font-size:13px;line-height:20px;color:#667091;text-align:center;">${msg("magicLinkFallbackBefore")} <a href="${magicLink}" target="_blank" style="color:#4a5475;text-decoration:underline;">${msg("magicLinkFallbackLink")}</a>.</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid #e6e8ef;font-size:0;line-height:0;height:1px;">&nbsp;</td></tr></table>
  <p style="margin:20px 0 0;font-size:13px;line-height:20px;color:#667091;text-align:center;">${msg("magicLinkIgnore")}</p>
</@layout.emailLayout>
