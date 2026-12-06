# E-mailové šablony přihlášení (Supabase Auth)

Stejný vzhled jako notifikace (logo, štítek, žlutý panel, oranžové tlačítko).
Nastavují se ručně v Supabase: **Authentication -> Emails -> Templates** (u starších
projektů **Authentication -> Email Templates**). U každé šablony vyplň **Subject**
a do **Message body** vlož obsah souboru (v režimu Source / HTML).

| Šablona v Supabase       | Soubor                      | Subject                              |
|--------------------------|-----------------------------|--------------------------------------|
| Confirm sign up          | potvrzeni-registrace.html   | Potvrď svůj e-mail na Remexo         |
| Reset password           | obnoveni-hesla.html         | Obnovení hesla na Remexo             |
| Magic link               | prihlaseni-odkazem.html     | Přihlášení do Remexo                 |
| Change email address     | zmena-emailu.html           | Potvrď změnu e-mailu na Remexo       |
| Invite user              | pozvanka.html               | Pozvánka do Remexo                   |
| Reauthentication         | overovaci-kod.html          | Tvůj ověřovací kód do Remexo         |

Proměnné ({{ .ConfirmationURL }}, {{ .Email }}, {{ .NewEmail }}, {{ .Token }}) jsou
Supabase a nesmí se měnit.

## Aby e-maily nešly do spamu
**Authentication -> Emails -> SMTP Settings -> Enable custom SMTP** a vyplnit stejné
údaje jako u funkce `notifikace` (Brevo): host `smtp-relay.brevo.com`, port `587`,
uživatel a SMTP klíč z Brevo, odesílatel `upozorneni@remexo.cz`, jméno `Remexo`.
Výchozí SMTP Supabase je jen na zkoušení: omezený počet e-mailů za hodinu a špatná doručitelnost.

V Brevo vypnout sledování kliknutí (Transactional -> Settings -> Tracking), jinak se
potvrzovací odkaz přepisuje přes Brevo a může přestat fungovat nebo vypadat podezřele.
