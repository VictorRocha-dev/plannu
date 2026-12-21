<#macro emailLayout>
<!DOCTYPE html>
<html lang="pt-BR" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light">
  <title>Plannu</title>
</head>
<body style="margin:0;padding:0;background-color:#f6f7fa;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f6f7fa;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="520" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:520px;">
          <tr>
            <td align="center" bgcolor="#101e4c" style="background-color:#101e4c;border-radius:20px 20px 0 0;padding:28px 32px;">
              <img src="${url.resourcesUrl}/img/plannu-logo.png" alt="Plannu" width="168" height="54" style="display:block;border:0;outline:none;text-decoration:none;width:168px;height:auto;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:24px;font-weight:700;color:#ffffff;">
            </td>
          </tr>
          <tr>
            <td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #e6e8ef;border-top:0;border-radius:0 0 20px 20px;padding:36px 32px 32px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;color:#101e4c;">
              <#nested>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:20px 16px 0;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;line-height:18px;color:#667091;">
              ${msg("emailFooter")}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
</#macro>
