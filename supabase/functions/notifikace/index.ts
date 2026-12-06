// REMEXO: odesílání e-mailových upozornění
//
// Spouští ji databáze při vzniku poptávky nebo nabídky, při dokončení
// zakázky a při nepřečtených zprávách.
// Nasazení: supabase functions deploy notifikace
//
// Potřebné proměnné (supabase secrets set ...):
//   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM
//   NOTIF_SECRET  – náhodný řetězec, kterým se databáze prokazuje
//
// BEZPEČNOST: funkce je veřejně dostupná na internetu, proto si
// na začátku ověří tajemství. Bez něj by kdokoliv mohl přes tvůj
// účet rozesílat e-maily.
//
// ZMĚNY OPROTI PŘEDCHOZÍ VERZI (30. 10., verze 2):
//  1) Předmět je čistě ASCII. Dřív do něj mohla proniknout "…" a knihovna
//     z ní udělala neplatnou hlavičku (mezery a dvojtečka uvnitř
//     "=?utf-8?Q?...?="), kterou poštovní servery berou jako podezřelou.
//  2) Tělo zprávy kódujeme sami (base64, řádky po 76 znacích, CRLF).
//     Kódování quoted-printable v knihovně denomailer 1.6.0 občas poškodí
//     české znaky na místě zalomení řádku, používá malá hex písmena
//     a nechává v těle holé LF.
//  3) Zpráva má textovou i HTML část (multipart/alternative).
//  4) Odesílatel má jméno ("Remexo <adresa>"), i když je v SMTP_FROM jen adresa.
//  5) Hlavička Auto-Submitted: auto-generated (strojově odeslané upozornění).
//  6) Bez zadaného města se nepíše žádné (dřív se tam doplnilo "Brno" / "Olomouc").
//  7) Zachováno z verze v repozitáři: kontrola a deduplikace adres příjemců,
//     strop 200 příjemců, událost "neprectene_zpravy".
//  8) Zachováno ze starší nasazené verze: odstranění řídicích znaků (RADKY).

import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const secret = Deno.env.get("NOTIF_SECRET") ?? "";

// Řídicí znaky včetně CR/LF a oddělovačů řádků Unicode (U+2028, U+2029).
// V hlavičce e-mailu (předmět) nesmí být nikdy: knihovna denomailer
// předmět zapíše tak, jak je, a zalomení řádku by dovolilo podstrčit
// další hlavičky (např. Bcc) nebo vlastní text zprávy.
const RADKY = /[\p{Cc}\p{Zl}\p{Zp}]+/gu;

// Zkrácení textu do předmětu. Tři tečky jsou ASCII, ne znak "…".
function zkratit(text: unknown, delka: number): string {
  const t = String(text ?? "").replace(RADKY, " ").trim();
  return t.length > delka ? t.slice(0, delka - 3).trimEnd() + "..." : t;
}

// Záložní varianta: předmět bez diakritiky a bez jakéhokoliv jiného znaku mimo ASCII.
// Zapne se proměnnou PREDMET_ASCII=1, kdyby se s kódovaným předmětem něco pokazilo.
function predmetASCII(text: unknown): string {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")        // háčky a čárky
    .replace(RADKY, " ")                    // žádné zalomení řádku v hlavičce
    .replace(/[^\x20-\x7e]/g, "")           // cokoliv dalšího mimo ASCII pryč
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Předmět s diakritikou. Knihovna denomailer by ho zabalila sama jako jedno
// kódované slovo bez zalomení: delší předmět se jí rozlomil a hlavička byla
// rozbitá. Proto ho zakódujeme my podle RFC 2047 (base64, slova do 75 znaků,
// oddělená zalomením s mezerou) a knihovně ho předáme s mezerou na začátku.
// Takový text nezačíná "=?" ani neobsahuje znak mimo ASCII, takže ho nechá být.
// Řídicí znaky z uživatelských dat se odstraní dřív, než se cokoliv kóduje.
function predmetHlavicka(text: unknown): string {
  const t = String(text ?? "").replace(RADKY, " ").replace(/\s{2,}/g, " ").trim();
  if (Deno.env.get("PREDMET_ASCII") === "1") return predmetASCII(t);
  if (!/[^\x20-\x7e]/.test(t)) return t;        // čisté ASCII jde beze změny

  const kodovac = new TextEncoder();
  const kusy: string[] = [];
  let kus = "", bajtu = 0;
  for (const znak of Array.from(t)) {
    const b = kodovac.encode(znak).length;
    if (bajtu + b > 42) { kusy.push(kus); kus = ""; bajtu = 0; }   // 42 B = 56 znaků base64
    kus += znak; bajtu += b;
  }
  if (kus) kusy.push(kus);
  return " " + kusy.map((k) => `=?UTF-8?B?${base64Radky(k)}?=`).join("\r\n ");
}

// Text -> UTF-8 -> base64 po řádcích do 76 znaků, oddělených CRLF.
function base64Radky(text: string): string {
  const bajty = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bajty.length; i += 0x8000) {
    bin += String.fromCharCode(...bajty.subarray(i, i + 0x8000));
  }
  return (btoa(bin).match(/.{1,76}/g) ?? []).join("\r\n");
}

// HTML část posíláme jako čisté ASCII (7bit): diakritika a emoji jako HTML entity.
// Brevo totiž do HTML vkládá sledovací pixel a při předkódovaném base64 ho vložilo
// doprostřed zakódovaného textu (v Gmailu pak svítilo zbloudilé "> nad kartou).
// Řádky se zalamují před 900 znaky (limit SMTP je 998) a řádek nikdy nezačíná tečkou.
function htmlASCII(html: string): string {
  const ascii = Array.from(html.replace(/\r\n|\r/g, "\n")).map((z) => {
    const kod = z.codePointAt(0)!;
    return kod > 126 ? `&#${kod};` : z;
  }).join("");
  const radky: string[] = [];
  for (let r of ascii.split("\n")) {
    while (r.length > 900) {
      let i = r.lastIndexOf(" ", 900);
      if (i < 1) i = 900;
      radky.push(r.slice(0, i));
      r = r.slice(i).replace(/^ +/, " ");
    }
    radky.push(r);
  }
  return radky.map((r) => (r.startsWith(".") ? "&#46;" + r.slice(1) : r)).join("\r\n");
}

// V textové části budou jen CRLF zalomení.
function naCRLF(text: string): string {
  return text.replace(/\r\n|\r|\n/g, "\r\n");
}

function odpoved(stav: number, telo: Record<string, unknown>) {
  return new Response(JSON.stringify(telo), {
    status: stav,
    headers: { "Content-Type": "application/json" },
  });
}

// Do e-mailu jdou jména a názvy od uživatelů, takže se escapují.
function esc(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const PATICKA =
  "Tento e-mail ti přišel, protože máš účet na Remexo. " +
  "Odhlásit upozornění můžeš v aplikaci v sekci Můj profil.";

const LOGO_URL = "https://remexo.cz/logo-email.png";

function sablonaHtml(
  nadpis: string, textHtml: string, odkaz: string, tlacitko: string,
  ikona: string, stitek: string, nahled: string,
) {
  return `<!DOCTYPE html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(nadpis)}</title></head><body>
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#f1f5f9;">${esc(nahled)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;margin:0;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;"><tr><td align="center" style="padding:28px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:20px;border:1px solid #e2e8f0;">
      <tr><td style="height:6px;line-height:6px;font-size:6px;background:#f59e0b;border-radius:20px 20px 0 0;">&nbsp;</td></tr>
      <tr><td style="padding:26px 28px 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td align="left"><img src="${LOGO_URL}" alt="Remexo" width="120" height="50" style="display:block;border:0;outline:none;"></td>
          <td align="right"><span style="display:inline-block;background:#fef3c7;color:#b45309;font-size:11px;font-weight:700;letter-spacing:1px;padding:6px 12px;border-radius:999px;">${esc(stitek)}</span></td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:22px 28px 30px;">
        <h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:#0f172a;">${ikona} ${esc(nadpis)}</h1>
        <div style="margin:0 0 26px;padding:16px 18px;background:#fffbeb;border-left:4px solid #f59e0b;border-radius:12px;font-size:15px;line-height:1.6;color:#475569;">${textHtml}</div>
        <a href="${odkaz}" style="display:inline-block;background:#f59e0b;color:#ffffff;text-decoration:none;padding:15px 30px;border-radius:12px;font-weight:700;font-size:16px;">${esc(tlacitko)} &rarr;</a>
        <p style="margin:18px 0 0;font-size:13px;color:#64748b;line-height:1.5;">Nebo otevři <a href="${odkaz}" style="color:#d97706;text-decoration:none;">app.remexo.cz</a></p>
      </td></tr>
      <tr><td style="padding:18px 28px 22px;border-top:1px solid #e2e8f0;">
        <p style="margin:0 0 4px;font-size:12px;font-weight:700;color:#475569;">Remexo &middot; řemeslníci z tvého okolí</p>
        <p style="margin:0;font-size:12px;color:#94a3b8;line-height:1.5;">${esc(PATICKA)}</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
}

function sablonaText(nadpis: string, textPlain: string, odkaz: string, tlacitko: string) {
  return [
    "REMEXO",
    "",
    nadpis,
    "",
    textPlain,
    "",
    `${tlacitko}: ${odkaz}`,
    "",
    "--",
    PATICKA,
    "",
  ].join("\n");
}

// Jméno odesílatele. Když je v SMTP_FROM jen adresa, přidá se "Remexo".
function odesilatel(): string {
  const z = (Deno.env.get("SMTP_FROM") ?? Deno.env.get("SMTP_USER") ?? "").trim();
  if (!z) return "";
  return z.includes("<") ? z : `Remexo <${z}>`;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return odpoved(405, { chyba: "Jen POST." });

  if (!secret || req.headers.get("x-remexo-secret") !== secret) {
    return odpoved(401, { chyba: "Neoprávněný požadavek." });
  }

  let telo;
  try {
    telo = await req.json();
  } catch {
    return odpoved(400, { chyba: "Neplatný požadavek." });
  }

  const { udalost, prijemci, nazev, mesto, kategorie, cena } = telo ?? {};

  // Adresy: jen platný tvar, bez duplicit, s pevným stropem.
  // Bez deduplikace by při chybě v dotazu přišlo jednomu člověku
  // deset stejných e-mailů; strop brání zneužití k rozesílce.
  const MAX_PRIJEMCU = 200;
  // Povolené jsou jen znaky, které se v adresách běžně vyskytují.
  // Volnější zápis by propustil i "<script>@x.cz".
  const platny = (e: unknown) =>
    typeof e === "string" && e.length <= 254 &&
    /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(e.trim());

  const seznam: string[] = Array.isArray(prijemci)
    ? [...new Set(prijemci.filter(platny).map((e) => String(e).trim().toLowerCase()))]
        .slice(0, MAX_PRIJEMCU)
    : [];
  if (!seznam.length) return odpoved(200, { odeslano: 0, poznamka: "Žádní příjemci." });

  const app = "https://app.remexo.cz";

  // Hodnoty od uživatelů: bez řídicích znaků, a to ve verzi pro HTML i pro text
  const c = (v: unknown) => String(v ?? "").replace(RADKY, " ").trim();
  const h = (v: unknown) => esc(c(v));

  let predmet: string, nadpis: string, textHtml: string, textPlain: string, tlacitko: string;
  let ikona = "🔔", stitek = "NOVÁ POPTÁVKA";

  if (udalost === "nova_poptavka") {
    const radek = [c(kategorie), c(mesto)].filter(Boolean).join(" · ");
    predmet = `Nová poptávka: ${zkratit(nazev, 45)}`;
    nadpis = "Nová poptávka ve tvém okolí";
    textHtml = `<strong>${h(nazev)}</strong>${radek ? `<br>${esc(radek)}` : ""}` +
      `<br><br>Kdo se ozve dřív, má větší šanci zakázku získat.`;
    textPlain = `${c(nazev)}\n${radek ? radek + "\n" : ""}\nKdo se ozve dřív, má větší šanci zakázku získat.`;
    tlacitko = "Zobrazit poptávku";
  } else if (udalost === "nova_nabidka") {
    predmet = `Nová nabídka: ${zkratit(nazev, 45)}`;
    nadpis = "Řemeslník ti poslal nabídku";
    const cenaTxt = c(cena) ? ` za ${c(cena)}` : "";
    textHtml = `Na tvoji poptávku <strong>${h(nazev)}</strong> dorazila nabídka${esc(cenaTxt)}.` +
      `<br><br>Podívej se na ni a rozhodni se, jestli ti sedí.`;
    textPlain = `Na tvoji poptávku "${c(nazev)}" dorazila nabídka${cenaTxt}.\n\n` +
      `Podívej se na ni a rozhodni se, jestli ti sedí.`;
    tlacitko = "Zobrazit nabídku";
    ikona = "💼"; stitek = "NOVÁ NABÍDKA";
  } else if (udalost === "neprectene_zpravy") {
    // kategorie nese počet nepřečtených zpráv (1 až 99)
    const pocet = Math.min(Math.max(Math.trunc(Number(kategorie)) || 1, 1), 99);
    const slovo = pocet === 1 ? "zprávu" : (pocet < 5 ? "zprávy" : "zpráv");
    predmet = `Čekají na tebe zprávy: ${zkratit(nazev, 40)}`;
    nadpis = pocet === 1 ? "Čeká na tebe zpráva" : `Čekají na tebe ${pocet} ${slovo}`;
    textHtml = `V konverzaci u zakázky <strong>${h(nazev)}</strong> máš nepřečtené zprávy.<br><br>` +
      `Druhá strana čeká na odpověď — čím dřív se ozveš, tím líp.`;
    textPlain = `V konverzaci u zakázky "${c(nazev)}" máš nepřečtené zprávy.\n\n` +
      `Druhá strana čeká na odpověď — čím dřív se ozveš, tím líp.`;
    tlacitko = "Přečíst zprávy";
    ikona = "💬"; stitek = "NOVÉ ZPRÁVY";
  } else if (udalost === "zakazka_hotova") {
    // kategorie nese informaci, komu píšeme
    const zakaznikovi = kategorie === "zakaznik";
    predmet = `Zakázka dokončena: ${zkratit(nazev, 45)}`;
    nadpis = zakaznikovi ? "Řemeslník označil práci za hotovou" : "Zákazník potvrdil dokončení";
    if (zakaznikovi) {
      textHtml = `U zakázky <strong>${h(nazev)}</strong> je hotovo.<br><br>` +
        `Zkontroluj práci a potvrď dokončení. Pak můžeš řemeslníka ohodnotit — pomůže to dalším lidem při výběru.`;
      textPlain = `U zakázky "${c(nazev)}" je hotovo.\n\n` +
        `Zkontroluj práci a potvrď dokončení. Pak můžeš řemeslníka ohodnotit — pomůže to dalším lidem při výběru.`;
    } else {
      textHtml = `Zákazník potvrdil dokončení zakázky <strong>${h(nazev)}</strong>.<br><br>Díky za odvedenou práci.`;
      textPlain = `Zákazník potvrdil dokončení zakázky "${c(nazev)}".\n\nDíky za odvedenou práci.`;
    }
    tlacitko = "Zobrazit zakázku";
    ikona = "✅"; stitek = "ZAKÁZKA";
  } else {
    return odpoved(400, { chyba: "Neznámá událost." });
  }

  const nahled = textPlain.split("\n").filter(Boolean).slice(0, 2).join(" · ");
  const html = sablonaHtml(nadpis, textHtml, app, tlacitko, ikona, stitek, nahled);
  const plain = sablonaText(nadpis, textPlain, app, tlacitko);

  const client = new SMTPClient({
    connection: {
      hostname: Deno.env.get("SMTP_HOST") ?? "",
      port: Number(Deno.env.get("SMTP_PORT") ?? "465"),
      tls: true,
      auth: {
        username: Deno.env.get("SMTP_USER") ?? "",
        password: Deno.env.get("SMTP_PASS") ?? "",
      },
    },
  });

  const from = odesilatel();
  const subject = predmetHlavicka(predmet);

  let odeslano = 0;
  const chyby: string[] = [];

  for (const email of seznam) {
    try {
      // Každému zvlášť, aby příjemci navzájem neviděli své adresy
      await client.send({
        from,
        to: email,
        subject,
        // Textová část base64, HTML jako čisté ASCII (viz htmlASCII); HTML je druhé, to se preferuje
        mimeContent: [
          {
            mimeType: 'text/plain; charset="utf-8"',
            content: base64Radky(naCRLF(plain)),
            transferEncoding: "base64",
          },
          {
            mimeType: 'text/html; charset="utf-8"',
            content: htmlASCII(html),
            transferEncoding: "7bit",
          },
        ],
        headers: { "Auto-Submitted": "auto-generated" },
      });
      odeslano++;
    } catch (e) {
      chyby.push(String(e).slice(0, 80));
    }
  }

  try { await client.close(); } catch { /* spojení už mohlo spadnout */ }

  // Adresy se do odpovědi nevrací, aby neskončily v logu
  return odpoved(200, { odeslano, selhalo: chyby.length });
});
