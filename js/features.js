// === POPTÁVKY, AI BOŘEK, TRŽIŠTĚ, MAPA A PROFIL ===
// Fotky v popisu poptávky existují ve dvou podobách:
//   ||FOTO||<cesta>          - nová, jen odkaz do Storage (bucket "poptavky")
//   ||PHOTO||<base64>||MIME||<typ>  - stará, celá fotka zakódovaná v textu
// Starou podobu čteme kvůli poptávkám, které vznikly dřív. Nové se už neukládají.
// Nahraje fotky poptávky do neveřejného bucketu "poptavky".
// Vrací seznam cest, které se uloží do popisu jako ||FOTO||<cesta>.
// ---- RUČNÍ ZADÁNÍ POPTÁVKY ----
// Bez tohoto by při výpadku Gemini nešlo poptávku zadat vůbec.
// Vyplní stejná pole, která jinak plní Bořek, takže dál pokračuje
// úplně stejný postup včetně fotek a kontaktů.
window.prepniNaRucni = function() {
    const rucni = document.getElementById("popt-rucni");
    const chat  = document.getElementById("popt-form");
    if (!rucni) return;
    const skryto = rucni.classList.contains("hidden");
    rucni.classList.toggle("hidden", !skryto);
    if (chat) chat.classList.toggle("hidden", skryto);
    if (skryto) {
        const vstup = document.getElementById("rucni-nazev");
        if (vstup) vstup.focus();
    }
};

window.potvrditRucni = function() {
    const nazev = (document.getElementById("rucni-nazev") || {}).value || "";
    const kat   = (document.getElementById("rucni-kat")   || {}).value || "Ostatní";
    const popis = (document.getElementById("rucni-popis") || {}).value || "";

    if (nazev.trim().length < 5) {
        window.showToast("Chybí název", "Napište prosím krátký název, alespoň 5 znaků.", "error");
        return;
    }
    if (popis.trim().length < 20) {
        window.showToast("Popis je moc krátký",
            "Popište závadu podrobněji, ať řemeslník ví, do čeho jde. Alespoň 20 znaků.", "error");
        return;
    }

    const nastav = (id, hodnota) => {
        const el = document.getElementById(id);
        if (el) el.innerText = hodnota;
    };
    nastav("r-nazev", nazev.trim());
    nastav("r-kat",   kat);
    nastav("r-popis", popis.trim());
    nastav("r-nal",   "Střední");
    nastav("r-cena",  "Dohodou");

    const rucni = document.getElementById("popt-rucni");
    if (rucni) rucni.classList.add("hidden");
    const vysledek = document.getElementById("popt-result");
    if (vysledek) {
        vysledek.classList.remove("hidden");
        vysledek.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    // I ruční cesta vede do stejného kroku s adresou
    if (window.vykresliGalerii) window.vykresliGalerii("photo-gallery-finalize", "photo-zone-finalize");
};

window.nahrajFotkyPoptavky = async function(idPoptavky, fotky) {
    if (!window.sb || !idPoptavky || !fotky || !fotky.length) return [];
    const cesty = [];

    for (let i = 0; i < fotky.length; i++) {
        const f = fotky[i];
        try {
            // base64 -> binární data, Storage neumí datový řetězec
            const bin = atob(f.base64);
            const pole = new Uint8Array(bin.length);
            for (let j = 0; j < bin.length; j++) pole[j] = bin.charCodeAt(j);
            const blob = new Blob([pole], { type: f.mime || "image/jpeg" });

            const pripona = (f.mime === "image/png") ? "png" : "jpg";
            const cesta = idPoptavky + "/" + (i + 1) + "." + pripona;

            const { error } = await window.sb.storage
                .from("poptavky")
                .upload(cesta, blob, { upsert: true, contentType: f.mime || "image/jpeg" });
            if (error) throw error;
            cesty.push(cesta);
        } catch (e) {
            // Jedna fotka navíc nestojí za shození celé poptávky
            console.warn("Fotku se nepodařilo nahrát:", e && e.message);
        }
    }

    if (fotky.length && !cesty.length) {
        window.showToast("Fotky se nepodařilo nahrát", "Poptávku jsme uložili bez nich. Můžeš je doplnit v detailu.", "error");
    }
    return cesty;
};

window.extractPhotoFromDesc = function(rawDesc) {
    if (!rawDesc) return { desc: "", photos: [], soubory: [] };

    // Nejdřív oddělíme odkazy do Storage
    const soubory = [];
    let zbytek = String(rawDesc).replace(/\n?\|\|FOTO\|\|([^\n|]+)/g, function(_, cesta) {
        const c = cesta.trim();
        if (c) soubory.push(c);
        return "";
    });

    // A pak staré base64
    const parts = zbytek.split("||PHOTO||");
    const desc = parts[0].trim();
    const photos = [];
    for (let i = 1; i < parts.length; i++) {
        const photoParts = parts[i].split("||MIME||");
        if (photoParts.length >= 2) {
            photos.push({ photo: photoParts[0], mime: photoParts[1].trim() });
        }
    }
    return { desc, photos, soubory };
};

// Fotky ve Storage nejsou veřejné, takže se na ně musí vystavit dočasný odkaz.
// To je asynchronní, ale karty se skládají jako text - proto se nejdřív vloží
// prázdné místo a odkaz se doplní až potom.
window.FOTKA_TRIDY = "w-full h-24 object-cover rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm cursor-pointer hover:opacity-80 transition bg-slate-100 dark:bg-slate-800";

window.fotkaMisto = function(cesta, tridy) {
    return '<img data-foto="' + window.escapeHtml(cesta) + '" alt="Fotka závady" class="' + (tridy || window.FOTKA_TRIDY) + '">';
};

// Menší čtvercový náhled do řádku. Velká varianta se hodí do mřížky,
// kde jsou fotky vedle sebe; samostatná fotka roztažená přes celou
// šířku se ošklivě ořízne.
window.FOTKA_TRIDY_NAHLED = "w-24 h-24 object-cover rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 cursor-pointer hover:opacity-80 transition";

window.doplnFotky = async function(korenovyPrvek) {
    if (!window.sb) return;
    const koren = korenovyPrvek || document;
    const prvky = Array.from(koren.querySelectorAll('img[data-foto]'));
    if (!prvky.length) return;

    const cesty = Array.from(new Set(prvky.map(el => el.dataset.foto)));
    try {
        const { data, error } = await window.sb.storage
            .from("poptavky")
            .createSignedUrls(cesty, 3600);   // odkaz platí hodinu
        if (error || !data) throw error || new Error("bez odpovedi");

        // Supabase podle verze vrací signedUrl nebo signedURL a path
        // nemusí být vyplněná - proto oba názvy i záloha podle pořadí.
        const mapa = {};
        data.forEach((z, i) => {
            if (!z) return;
            const url = z.signedUrl || z.signedURL || z.signedurl;
            if (!url) return;
            const klic = z.path || cesty[i];
            if (klic) mapa[klic] = url;
        });

        prvky.forEach(el => {
            const url = mapa[el.dataset.foto];
            if (!url) { el.remove(); return; }   // nemá k ní přístup
            el.src = url;
            el.removeAttribute("data-foto");
            el.onclick = () => window.openLightbox(url);
        });
    } catch (e) {
        // Když se odkazy nepodaří získat, radši nic než rozbité obrázky
        prvky.forEach(el => el.remove());
    }
};

window.openRatingModal = function(index, sbId) {
    document.getElementById("rating-req-index").value = index;
    document.getElementById("rating-req-sbid").value = sbId;
    window.setRating(5);
    document.getElementById("rating-comment").value = "";
    const modal = document.getElementById("rating-modal");
    modal.classList.remove("hidden"); void modal.offsetWidth; modal.classList.add("opacity-100");
};

window.closeRatingModal = function() {
    const modal = document.getElementById("rating-modal");
    if (modal) { modal.classList.remove("opacity-100"); setTimeout(() => modal.classList.add("hidden"), 300); }
};

window.setRating = function(val) {
    window.currentRatingValue = val;
    document.getElementById("star-rating-container").querySelectorAll("i").forEach((star, idx) => {
        star.classList.toggle("text-yellow-400", idx < val);
        star.classList.toggle("text-slate-300", idx >= val);
    });
};

// === ZRUŠENÍ ZAKÁZKY A ODSTOUPENÍ ===

window.zavritZruseni = function() {
    const m = document.getElementById("zruseni-modal");
    if (!m) return;
    m.classList.remove("opacity-100");
    setTimeout(() => m.classList.add("hidden"), 250);
};

window._otevritZruseni = function(nadpis, popis, akce) {
    const m = document.getElementById("zruseni-modal");
    if (!m) return;
    document.getElementById("zruseni-nadpis").innerText = nadpis;
    document.getElementById("zruseni-popis").innerText = popis;
    document.getElementById("zruseni-duvod").value = "";
    const btn = document.getElementById("zruseni-potvrdit");
    btn.onclick = async () => {
        const duvod = (document.getElementById("zruseni-duvod").value || "").trim();
        btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>';
        btn.disabled = true;
        await akce(duvod);
        btn.innerHTML = "Potvrdit";
        btn.disabled = false;
    };
    m.classList.remove("hidden");
    void m.offsetWidth;
    m.classList.add("opacity-100");
};

// Zákazník ruší přidělenou zakázku – práce končí
window.zrusitZakazku = function(index, sbId) {
    window._otevritZruseni(
        "Zrušit zakázku?",
        "Řemeslník se o zrušení dozví. Zakázka se uzavře a už na ni nepůjde reagovat.",
        async (duvod) => {
            const { error } = await window.sb.from("requests").update({
                status: "cancelled",
                zruseno_kym: "zakaznik",
                zruseno_kdy: new Date().toISOString(),
                zruseno_duvod: duvod || null
            }).eq("id", sbId);

            if (error) {
                window.showToast("Nepodařilo se zrušit", error.message || "Zkus to prosím znovu.", "error");
                return;
            }
            window.zavritZruseni();
            window.showToast("Zakázka zrušena", "Řemeslníkovi jsme dali vědět.", "info");
            if (window.loadCustomerRequestsFromDB) window.loadCustomerRequestsFromDB();
        }
    );
};

// Řemeslník odstupuje – zakázka se vrací na tržiště, ať zákazník nezůstane na suchu
window.odstoupitZeZakazky = function(requestId) {
    window._otevritZruseni(
        "Odstoupit ze zakázky?",
        "Zakázka se vrátí na Tržiště, aby si zákazník mohl vybrat někoho jiného. Tvoje nabídka se zruší.",
        async (duvod) => {
            if (!window.sb) return;

            // Přímý update tady padal na pravidlech databáze: nový řádek
            // už neměl craftsman_id, takže nesplnil podmínku, která ho
            // pustila dovnitř. Zápis důvodu, uvolnění zakázky i zrušení
            // nabídky proto řeší databázová funkce jedním voláním.
            const { error } = await window.sb.rpc("odstoupit_ze_zakazky", {
                p_request_id: String(requestId),
                p_duvod: duvod || null
            });

            if (error) {
                window.showToast("Nepodařilo se odstoupit", error.message || "Zkus to prosím znovu.", "error");
                return;
            }

            window.zavritZruseni();
            // Vlastní odstoupení nemá spustit hlášku "Nabídka odmítnuta"
            if (window._mojeNabidky && window._mojeNabidky.has(String(requestId))) {
                const zaznam = window._mojeNabidky.get(String(requestId));
                window._mojeNabidky.set(String(requestId), Object.assign({}, zaznam, { stav: "rejected", duvod: null }));
            }
            window.showToast("Odstoupil jsi ze zakázky", duvod
                ? "Zákazník uvidí tvůj důvod a vybere si jiného řemeslníka."
                : "Zakázka je zpět na Tržišti a zákazník si vybere jiného řemeslníka.", "info");
            if (window.loadCraftsmanJobsFromDB) window.loadCraftsmanJobsFromDB();
            if (window.nactiMojeNabidky) window.nactiMojeNabidky();
        }
    );
};

// Zákazník mlčí i po týdnu od ohlášení – řemeslník zakázku uzavře sám
window.uzavritBezPotvrzeni = async function(requestId, btnEl) {
    // Zákazník zakázku neuzavírá sám. Označí ji za hotovou a čeká se,
    // až to potvrdí i řemeslník. Bez toho by šlo uzavřít práci,
    // kterou druhá strana za hotovou nepovažuje.
    if (!window.sb) return;
    const orig = btnEl ? btnEl.innerHTML : "";
    if (btnEl) { btnEl.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Odesílám...'; btnEl.disabled = true; }

    try {
        // Když už řemeslník dokončení navrhl, zákazník ho tímhle potvrzuje
        const { data: stav } = await window.sb.from("requests")
            .select("dokonceni_navrzeno").eq("id", requestId).maybeSingle();

        if (stav && stav.dokonceni_navrzeno) {
            const { data, error } = await window.sb.from("requests")
                .update({ status: "done" }).eq("id", requestId).eq("status", "active").select("id");
            if (error) throw error;
            if (!data || !data.length) {
                window.showToast("Zakázku nelze uzavřít", "Její stav se mezitím změnil. Načti prosím stránku znovu.", "info");
            } else {
                window.showToast("Zakázka dokončena", "Díky! Nezapomeň řemeslníka ohodnotit.", "success");
            }
        } else {
            const { error } = await window.sb.from("requests")
                .update({ dokonceni_navrzeno_zakaznikem: new Date().toISOString() })
                .eq("id", requestId).eq("status", "active");
            if (error) throw error;
            window.showToast("Označeno jako hotové", "Čekáme, až to potvrdí i řemeslník. Pak bude zakázka uzavřená.", "info");
        }

        if (window.loadRequestsFromDB) await window.loadRequestsFromDB();
    } catch (e) {
        window.showToast("Nepovedlo se", e.message, "error");
    } finally {
        if (btnEl) { btnEl.innerHTML = orig; btnEl.disabled = false; }
    }
};


// Kolik dní uplynulo od ohlášení hotovo
window.dnuOdOhlaseni = function(kdy) {
    if (!kdy) return 0;
    return Math.floor((Date.now() - new Date(kdy).getTime()) / 86400000);
};

// Řemeslník oznámí, že je hotovo – potvrdit to musí zákazník
// Řemeslník potvrzuje, že práce je hotová. Volá se ve chvíli,
// kdy dokončení navrhl zákazník - pak se zakázka rovnou uzavře.
window.potvrditDokonceniRemeslnikem = async function(requestId, btnEl) {
    if (!window.sb) return;
    const orig = btnEl ? btnEl.innerHTML : "";
    if (btnEl) { btnEl.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Potvrzuji...'; btnEl.disabled = true; }

    try {
        const { data, error } = await window.sb.from("requests")
            .update({ status: "done", dokonceni_navrzeno: new Date().toISOString() })
            .eq("id", requestId).eq("status", "active").select("id");
        if (error) throw error;

        if (!data || !data.length) {
            window.showToast("Nelze potvrdit", "Stav zakázky se mezitím změnil. Načti prosím stránku znovu.", "info");
        } else {
            window.showToast("Zakázka dokončena", "Obě strany potvrdily hotovo.", "success");
        }
        if (window.loadCraftJobsFromDB) await window.loadCraftJobsFromDB();
    } catch (e) {
        window.showToast("Nepovedlo se", e.message, "error");
    } finally {
        if (btnEl) { btnEl.innerHTML = orig; btnEl.disabled = false; }
    }
};

window.navrhnoutDokonceni = async function(requestId, btnEl) {
    if (!window.sb) return;
    const orig = btnEl ? btnEl.innerHTML : "";
    if (btnEl) { btnEl.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Odesílám...'; btnEl.disabled = true; }

    const { error } = await window.sb.from("requests")
        .update({ dokonceni_navrzeno: new Date().toISOString() })
        .eq("id", requestId);

    if (error) {
        window.showToast("Nepodařilo se odeslat", error.message || "Zkus to prosím znovu.", "error");
        if (btnEl) { btnEl.innerHTML = orig; btnEl.disabled = false; }
        return;
    }

    window.showToast("Odesláno zákazníkovi ✅", "Až práci potvrdí, zakázka se uzavře a můžeš dostat hodnocení.", "success");
    if (window.loadCraftsmanJobsFromDB) window.loadCraftsmanJobsFromDB();
};

window.submitRating = async function() {
    const index = document.getElementById("rating-req-index").value;
    const sbId = document.getElementById("rating-req-sbid").value;
    const btn = document.getElementById("btn-submit-rating");
    const orig = btn.innerHTML;
    const hvezdicky = window.currentRatingValue || 5;
    const komentar = (document.getElementById("rating-comment")?.value || "").trim();

    btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Ukládám...'; btn.disabled = true;

    const vratTlacitko = () => { btn.innerHTML = orig; btn.disabled = false; };

    if (sbId !== "null" && window.sb) {
        // Kdo zakázku odvedl – bez toho by hodnocení nemělo komu patřit
        const { data: poptavka, error: chybaNacteni } = await window.sb.from("requests")
            .select("craftsman_id, status").eq("id", sbId).maybeSingle();

        if (chybaNacteni) {
            window.showToast("Nepodařilo se uložit hodnocení", chybaNacteni.message || "Zkus to prosím znovu.", "error");
            vratTlacitko();
            return;
        }

        const { error: chybaStavu } = await window.sb.from("requests")
            .update({ status: "done" }).eq("id", sbId);
        if (chybaStavu) {
            window.showToast("Nepodařilo se dokončit zakázku", chybaStavu.message || "Zkus to prosím znovu.", "error");
            vratTlacitko();
            return;
        }

        if (poptavka && poptavka.craftsman_id) {
            const { error: chybaHodnoceni } = await window.sb.from("hodnoceni").insert({
                request_id: sbId,
                craftsman_id: poptavka.craftsman_id,
                customer_id: window.APP_USER.id,
                hvezdicky: hvezdicky,
                komentar: komentar || null
            });
            // 23505 = zakázka už jednou hodnocená, to není chyba k řešení
            if (chybaHodnoceni && chybaHodnoceni.code !== "23505") {
                window.showToast("Zakázka dokončena", "Hodnocení se ale nepodařilo uložit: " + (chybaHodnoceni.message || ""), "error");
                window.STATE.requests[index].status = "done";
                if(window.refreshRequestsList)window.refreshRequestsList();
                vratTlacitko();
                window.closeRatingModal();
                return;
            }
        }
    }

    window.STATE.requests[index].status = "done";
    if(window.refreshRequestsList)window.refreshRequestsList(); if(window.refreshDashboard)window.refreshDashboard();
    vratTlacitko();
    window.closeRatingModal();
    window.showToast("Hotovo! ⭐", "Děkujeme za hodnocení, pomůže ostatním zákazníkům.", "success");
};

// Průměrné hodnocení řemeslníka a počet hodnocení
window.nactiHodnoceni = async function(craftsmanId) {
    if (!window.sb || !craftsmanId) return { prumer: null, pocet: 0 };
    try {
        const { data, error } = await window.sb.from("hodnoceni")
            .select("hvezdicky").eq("craftsman_id", craftsmanId);
        if (error || !data || data.length === 0) return { prumer: null, pocet: 0 };
        const soucet = data.reduce((a, h) => a + (h.hvezdicky || 0), 0);
        return { prumer: (soucet / data.length), pocet: data.length };
    } catch (e) {
        return { prumer: null, pocet: 0 };
    }
};

// Smaže fotky poptávky ze Storage (bucket "poptavky").
// MUSÍ proběhnout dřív, než se poptávka smaže z tabulky: pravidlo pro mazání souborů
// hledá poptávku v tabulce requests a ověřuje, že patří přihlášenému. Po jejím smazání
// by už soubory smazat nešly a zůstaly by ve Storage navždy.
// Chyba tady poptávku nezastaví, uživatel ji smazat chce. Osiřelé soubory zachytí
// kontrolní dotaz 3_osirele_soubory.sql.
window.smazFotkyPoptavky = async function(idPoptavky, popis) {
    if (!window.sb || !idPoptavky) return 0;
    const id = String(idPoptavky);
    const cesty = new Set();

    try {
        // 1) všechno, co leží ve složce této poptávky
        const { data } = await window.sb.storage.from("poptavky").list(id, { limit: 100 });
        (data || []).forEach(function(f) { if (f && f.name) cesty.add(id + "/" + f.name); });
    } catch (e) {
        console.warn("Výpis fotek poptávky selhal:", e && e.message);
    }

    try {
        // 2) cesty uložené v popisu, ale jen z vlastní složky poptávky, nikdy cizí
        const ex = window.extractPhotoFromDesc ? window.extractPhotoFromDesc(popis) : { soubory: [] };
        (ex.soubory || []).forEach(function(c) {
            if (c.indexOf(id + "/") === 0 && c.indexOf("..") === -1) cesty.add(c);
        });
    } catch (e) {
        console.warn("Čtení cest z popisu selhalo:", e && e.message);
    }

    if (!cesty.size) return 0;
    try {
        const { data, error } = await window.sb.storage.from("poptavky").remove(Array.from(cesty));
        if (error) { console.warn("Fotky poptávky se nesmazaly:", error.message); return 0; }
        const smazano = (data || []).length;
        if (smazano < cesty.size) console.warn("Ze Storage se smazalo " + smazano + " z " + cesty.size + " fotek.");
        return smazano;
    } catch (e) {
        console.warn("Fotky poptávky se nesmazaly:", e && e.message);
        return 0;
    }
};

window.confirmDelete = function(index, sbId) {
    window._pendingDelete = { index, sbId };
    const modal = document.getElementById("confirm-modal");
    if (modal) { modal.classList.remove("hidden"); void modal.offsetWidth; modal.classList.add("opacity-100"); }
};

window.closeConfirmModal = function() {
    const modal = document.getElementById("confirm-modal");
    if (modal) { modal.classList.remove("opacity-100"); setTimeout(() => modal.classList.add("hidden"), 300); }
    window._pendingDelete = null;
};

window.doConfirmDelete = function() {
    if (!window._pendingDelete) return;
    const { index, sbId } = window._pendingDelete;
    window.closeConfirmModal();
    window._doDeleteRequest(index, sbId);
};

window._doDeleteRequest = async function(index, sbId) {
    // Rozdělanou zakázku smazat nejde – řemeslník na ní pracuje
    const poptavka = window.STATE.requests[index];
    if (poptavka && poptavka.status !== "waiting") {
        window.showToast(
            "Tuto poptávku nelze smazat",
            poptavka.status === "done"
                ? "Dokončené zakázky zůstávají v historii kvůli hodnocení."
                : "Řemeslník už na ní pracuje. Nejdřív zakázku uzavři.",
            "error"
        );
        return;
    }

    if(sbId&&window.sb){
        try {
            // Stav si ověříme znovu v databázi: stránka mohla být zastaralá (jiné okno či zařízení)
            // a mazání fotek už nejde vzít zpět. Chyba dotazu mazání neblokuje.
            const { data: akt } = await window.sb.from("requests").select("status").eq("id",sbId).maybeSingle();
            if (akt && akt.status !== "waiting") {
                window.showToast(
                    "Tuto poptávku nelze smazat",
                    akt.status === "done"
                        ? "Dokončené zakázky zůstávají v historii kvůli hodnocení."
                        : "Řemeslník už na ní pracuje. Nejdřív zakázku uzavři.",
                    "error"
                );
                return;
            }
            await window.smazFotkyPoptavky(sbId, poptavka && poptavka.popis);   // dřív než poptávka, viz výše
            await window.sb.from("offers").delete().eq("request_id",sbId);
            await window.sb.from("messages").delete().eq("conversation_id",String(sbId));
            const {error}=await window.sb.from("requests").delete().eq("id",sbId);
            if(error){
                window.showToast("Smazání se nezdařilo", error.message || "Zkontroluj oprávnění (RLS) v databázi.", "error");
                return;
            }
        } catch(e){
            window.showToast("Smazání se nezdařilo", e.message || "Zkus to prosím znovu.", "error");
            return;
        }
    }
    window.STATE.requests.splice(index,1);
    if(window.refreshRequestsList)window.refreshRequestsList(); if(window.refreshDashboard)window.refreshDashboard();
    window.showToast("Smazáno","Poptávka byla úspěšně smazána.","info");
};

window.deleteRequest = function(index, sbId) { window.confirmDelete(index, sbId); };

window.handleProfilePhoto = async function(input) {
    const file = input.files[0]; if (!file) return;
    if (file.size > 10000000) { window.showToast("Fotka je příliš velká", "Maximální velikost je 10 MB.", "error"); return; }
    const compressedBlob = await new Promise(function(resolve) {
        const fr = new FileReader();
        fr.onload = function(e) {
            const img = new Image();
            img.onload = function() {
                const MAX = 600; let w = img.width, h = img.height;
                if(w>h){if(w>MAX){h=Math.round(h*MAX/w);w=MAX;}}else{if(h>MAX){w=Math.round(w*MAX/h);h=MAX;}}
                const canvas = document.createElement("canvas"); canvas.width=w; canvas.height=h;
                canvas.getContext("2d").drawImage(img,0,0,w,h);
                const preview = canvas.toDataURL("image/jpeg", 0.9);
                document.querySelectorAll("#prof-avatar-img").forEach(function(el){ el.src=preview; el.style.objectFit="cover"; });
                document.getElementById("user-avatar").src = preview;
                canvas.toBlob(function(blob){ resolve(blob); }, "image/jpeg", 0.9);
            };
            img.onerror = function() { resolve(null); }; img.src = e.target.result;
        };
        fr.onerror = function() { resolve(null); }; fr.readAsDataURL(file);
    });
    if (!compressedBlob) { window.showToast("Chyba", "Nepodařilo se načíst obrázek.", "error"); return; }
    if (!window.sb || !window.APP_USER) { window._profilePhotoBlob = compressedBlob; return; }
    window.showToast("Nahrávám...", "Ukládám profilovou fotku.", "info");
    try {
        const path = window.APP_USER.id + ".jpg";
        const { error: upErr } = await window.sb.storage.from("avatars").upload(path, compressedBlob, { upsert: true, contentType: "image/jpeg" });
        if (upErr) throw new Error(upErr.message);
        const { data: urlData } = window.sb.storage.from("avatars").getPublicUrl(path);
        await window.sb.auth.updateUser({ data: { avatar_url: urlData.publicUrl } });
        const { data: fresh } = await window.sb.auth.getUser();
        if (fresh?.user) window.APP_USER = fresh.user;
        const displayUrl = urlData.publicUrl + "?v=" + Date.now();
        document.getElementById("user-avatar").src = displayUrl;
        document.querySelectorAll("#prof-avatar-img").forEach(function(el){ el.src=displayUrl; });
        if (window.APP_USER) delete window._avatarCache[window.APP_USER.id];
        window._profilePhotoBlob = null;
        window.showToast("Fotka nahrána! 📸", "Profilová fotka byla úspěšně uložena.", "success");
    } catch(err) { window._profilePhotoBlob = compressedBlob; window.showToast("Chyba fotky", err.message, "error"); }
};

// Nastavení e-mailových upozornění (profiles.chce_emaily). Čte se zvlášť od
// nactiOvereni, protože ta běží jen pro řemeslníky a zákazník ji potřebuje taky.
// Dokud se hodnota nenačte, políčko je vypnuté a při ukládání se nepřepisuje,
// aby se omylem nezapnuly e-maily někomu, kdo si je vypnul.
window.nactiEmailyNastaveni = async function() {
    const pole = document.getElementById("prof-emaily");
    if (!pole || !window.APP_USER) return;
    try {
        const { data, error } = await window.sb
            .from("profiles").select("chce_emaily").eq("id", window.APP_USER.id).single();
        if (error) throw error;
        pole.checked = data.chce_emaily !== false;
        pole.disabled = false;
        pole.dataset.nacteno = "1";
    } catch (e) { /* políčko zůstane vypnuté a neuloží se */ }
};

// Stav ověření a IČO se čtou z profiles, ne z tokenu - v tokenu si je
// uživatel může nastavit sám, což by z ověření udělalo ozdobu.
window.nactiOvereni = async function() {
    const badge = document.getElementById("prof-stav-overeni");
    const icoPole = document.getElementById("prof-ico");
    if (!badge && !icoPole) return;

    try {
        const { data, error } = await window.sb
            .from("profiles").select("ico, overeno, adresa").eq("id", window.APP_USER.id).single();
        if (error) throw error;

        if (icoPole && data.ico) icoPole.value = data.ico;
        var adresaPole = document.getElementById("prof-adresa");
        if (adresaPole && data.adresa) adresaPole.value = data.adresa;
        if (!badge) return;

        if (data.overeno) {
            badge.textContent = "Ověřeno";
            badge.className = "shrink-0 text-xs font-bold px-3 py-1.5 rounded-lg bg-green-100 dark:bg-green-500/15 text-green-700 dark:text-green-400 whitespace-nowrap";
        } else if (data.ico) {
            badge.textContent = "Čeká na kontrolu";
            badge.className = "shrink-0 text-xs font-bold px-3 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 whitespace-nowrap";
        } else {
            badge.textContent = "Neověřeno";
            badge.className = "shrink-0 text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 whitespace-nowrap";
        }
    } catch (e) {
        if (badge) badge.textContent = "Stav se nepodařilo zjistit";
    }
};

window.saveProfile = async function(btnNode) {
    if (!window.sb || !window.APP_USER) return;
    const orig = btnNode.innerHTML; btnNode.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Ukládám...'; btnNode.disabled = true;
    try {
        const updateData = { full_name: document.getElementById("prof-name").value.trim(), phone: document.getElementById("prof-phone").value.trim(), city: document.getElementById("prof-city").value.trim(), bio: document.getElementById("prof-bio")?.value.trim()||"" };
        // Telefon se ověří DŘÍV než se nahraje fotka. Po nahrání už by se při chybném
        // čísle fotka přepsala, ale adresa by se do profilu neuložila.
        const phoneInput = document.getElementById('prof-phone');
        if (phoneInput) {
            const cleanPhone = phoneInput.value.replace(/[\s\-().]/g, '');
            if (cleanPhone.length !== 0 && !/^(\+420|00420)?\d{9}$/.test(cleanPhone)) {
                window.showToast("Chyba", "Telefonní číslo musí mít 9 číslic.", "error");
                return;
            }
        }
        // Nahrání fotky může selhat (oprávnění, síť, velikost). Dřív se chyba zahodila
        // a do profilu se uložila adresa souboru, který neexistuje. Teď se při chybě adresa
        // neukládá a uživatel se to dozví.
        let fotkaSelhala = false;
        if (window._profilePhotoBlob) {
            btnNode.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Nahrávám fotku...';
            const path = window.APP_USER.id + ".jpg";
            let chybaFotky = null;
            try {
                const odpovedUpload = await window.sb.storage.from("avatars").upload(path, window._profilePhotoBlob, { upsert: true, contentType: "image/jpeg" });
                chybaFotky = odpovedUpload && odpovedUpload.error;
            } catch (e) {
                chybaFotky = e || new Error("Nahrání selhalo");
            }
            if (chybaFotky) {
                console.warn("Nahrání avataru selhalo:", chybaFotky.message || chybaFotky);
                fotkaSelhala = true;
            } else {
                const { data: urlData } = window.sb.storage.from("avatars").getPublicUrl(path);
                updateData.avatar_url = urlData.publicUrl;
            }
            // Po pokusu se čekající fotka zahodí: stránka dál ukazuje uložený avatar
            // a při chybě si uživatel vybere fotku znovu.
            window._profilePhotoBlob = null;
        }
        btnNode.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Ukládám profil...';
        const { data, error } = await window.sb.auth.updateUser({ data: updateData });
        if (error) throw error;
        const freshUser = (await window.sb.auth.getUser()).data?.user || data.user;
        window.APP_USER = freshUser;
        if (window.zvyrazniChybejiciProfil) window.zvyrazniChybejiciProfil();
        const name = freshUser.user_metadata?.full_name || updateData.full_name;
        const savedAvatarUrl = freshUser.user_metadata?.avatar_url || updateData.avatar_url;
        const displayUrl = savedAvatarUrl || ("https://api.dicebear.com/7.x/avataaars/svg?seed=" + encodeURIComponent(name) + "&backgroundColor=" + (window.APP_ROLE==="customer"?"f59e0b":"0f172a"));
        
        try {
            // IČO patří do profiles, ne do veřejného profilu.
            // Příznak overeno tady vědomě neposíláme - nastavuje ho jen admin
            // a spouštěč v databázi by pokus stejně odmítl.
            const icoPole = document.getElementById("prof-ico");
            if (icoPole) {
                const ico = (icoPole.value || "").replace(/\s/g, "");
                if (ico === "" || /^\d{8}$/.test(ico)) {
                    await window.sb.from('profiles').update({ ico: ico || null }).eq('id', window.APP_USER.id);
                } else {
                    window.showToast("IČO nemá osm číslic", "Zbytek profilu jsme uložili, IČO ne.", "error");
                }
            }

            // E-mailová upozornění: ukládá se jen když se hodnota úspěšně načetla
            const emailyPole = document.getElementById("prof-emaily");
            if (emailyPole && emailyPole.dataset.nacteno === "1") {
                const { error: chybaEmaily } = await window.sb.from('profiles')
                    .update({ chce_emaily: emailyPole.checked }).eq('id', window.APP_USER.id);
                if (chybaEmaily) window.showToast("Upozornění se nepodařilo uložit", "Zbytek profilu jsme uložili.", "error");
            }

            // Neveřejnou adresu přepočítáme na souřadnice, ať řemeslník vidí
            // na tržišti vzdálenost. Vědomě NEpoužíváme pole "city" - to jde
            // do public_profiles a adresa bydliště tam nemá co dělat.
            // Selhání geokódování není důvod shodit uložení profilu.
            var adresaPole = document.getElementById("prof-adresa");
            if (window.APP_ROLE === "craftsman" && adresaPole && window.ulozPolohuRemeslnika) {
                await window.ulozPolohuRemeslnika(adresaPole.value);
            }

            await window.sb.from('public_profiles').upsert({
                id: window.APP_USER.id,
                full_name: name,
                avatar_url: displayUrl,
                role: window.APP_ROLE,
                city: updateData.city,
                bio: updateData.bio
            });
        } catch (dbErr) {
            console.error("Nepodařilo se uložit veřejný profil:", dbErr);
            window.showToast("Profil uložen jen částečně", "Tvoje jméno a fotka se nemusí ostatním zobrazit správně.", "error");
        }

        document.getElementById("user-name").innerText = name;
        document.getElementById("user-avatar").src = displayUrl;
        document.querySelectorAll("#prof-avatar-img").forEach(function(img) { img.src = displayUrl; });
        if (fotkaSelhala) {
            window.showToast("Profil uložen, fotka ne", "Fotku se nepodařilo nahrát. Vyber ji prosím znovu a ulož.", "error");
        } else {
            window.showToast("Profil uložen! ✅", "Tvoje změny byly úspěšně uloženy.", "success");
        }

        // Pokud čekala poptávka z webu na vyplnění profilu, teď ji dokončíme
        if (window.PENDING_POPTAVKA && window.applyPendingPoptavka) {
            setTimeout(() => window.applyPendingPoptavka(), 800);
        }
    } catch(e) {
        if (!window.resitZtracenePrihlaseni(e)) {
            window.showToast("Chyba ukládání", e.message, "error");
        }
    }
    finally { btnNode.innerHTML = orig; btnNode.disabled = false; }
};

// Když vyprší nebo se zneplatní přihlášení (typicky po změně hesla nebo
// odhlášení na jiném zařízení), Supabase vrátí technickou hlášku typu
// "Auth session missing". Uživatel z ní nepozná, co se stalo.
window.jePotrebaZnovuPrihlasit = function(e) {
    const t = String((e && (e.message || e.error_description)) || "").toLowerCase();
    return t.includes("session missing")
        || t.includes("session_not_found")
        || t.includes("jwt expired")
        || t.includes("invalid claim")
        || t.includes("refresh_token_not_found")
        || t.includes("not authenticated");
};

window.resitZtracenePrihlaseni = function(e) {
    if (!window.jePotrebaZnovuPrihlasit(e)) return false;
    window.showToast(
        "Přihlášení vypršelo",
        "Nejspíš jsi změnil heslo nebo se odhlásil na jiném zařízení. Přihlas se prosím znovu.",
        "info"
    );
    // Necháme uživatele hlášku přečíst, teprve pak ho vrátíme na přihlášení
    setTimeout(async () => {
        try { await window.sb.auth.signOut(); } catch (chyba) {}
        window.location.reload();
    }, 2500);
    return true;
};

window.callGeminiAPI = async function(parts, rezim, useJson) {
    // Endpoint běží na veřejné adrese, takže si ověřuje, kdo se ptá.
    // Bez tokenu vrátí 401 a Gemini se vůbec nezavolá.
    let token = null;
    try {
        const { data } = await window.sb.auth.getSession();
        token = data?.session?.access_token || null;
    } catch (e) {}

    const hlavicky = { 'Content-Type': 'application/json' };
    if (token) hlavicky['Authorization'] = 'Bearer ' + token;

    const res = await fetch('/api/borek-ai', { method:'POST', headers: hlavicky, body: JSON.stringify({parts, rezim, useJson}) });
    const data = await res.json();
    if (!res.ok) {
        const e = new Error(data.error || 'API chyba');
        // Přetížení modelu není chyba aplikace - uživateli to řekneme jinak
        e.pretizeno = !!data.pretizeno;
        throw e;
    }
    return data.text;
};

// Fotky se nahrávají u Bořka, ale druhá zóna v kroku s adresou
// zůstávala prázdná - lidé je proto nahrávali podruhé a měli je dvakrát.
// Tohle do ní vykreslí to, co už nahrané je.
window.vykresliGalerii = function(galleryId, zoneId) {
    const gallery = document.getElementById(galleryId);
    const zone = document.getElementById(zoneId);
    if (!gallery) return;

    const fotky = window.poptPhotos || [];
    gallery.innerHTML = "";

    if (!fotky.length) {
        gallery.classList.add("hidden");
        if (zone) zone.classList.remove("hidden");
        return;
    }

    fotky.forEach(f => {
        const img = document.createElement("img");
        img.src = "data:" + (f.mime || "image/jpeg") + ";base64," + f.base64;
        img.className = "w-full h-20 object-cover rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 pointer-events-auto cursor-pointer";
        img.onclick = (e) => { e.stopPropagation(); window.openLightbox(img.src); };
        gallery.appendChild(img);
    });

    gallery.classList.remove("hidden");
    if (zone) zone.classList.add("hidden");
};

window.MAX_FOTEK = 5;
window.MAX_VELIKOST_FOTKY = 5 * 1024 * 1024;   // shodné s limitem zásobníku

// Vykreslí galerii z window.poptPhotos. Musí projít celé pole, ne jen
// poslední výběr - jinak se fotky v poli hromadí, ale vidět je jen část.
function vykresliGalerii(galleryId, zoneId) {
    const gallery = document.getElementById(galleryId);
    const zone = document.getElementById(zoneId);
    if (!gallery) return;

    const fotky = window.poptPhotos || [];
    gallery.innerHTML = "";

    if (!fotky.length) {
        gallery.classList.add("hidden");
        if (zone) zone.classList.remove("hidden");
        return;
    }

    gallery.classList.remove("hidden");
    if (zone) zone.classList.add("hidden");

    fotky.forEach(function (p, idx) {
        const url = "data:" + (p.mime || "image/jpeg") + ";base64," + p.base64;
        const obal = document.createElement("div");
        obal.className = "relative pointer-events-auto";

        const imgEl = document.createElement("img");
        imgEl.src = url;
        imgEl.className = "w-full h-20 object-cover rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 cursor-pointer hover:opacity-80 transition";
        imgEl.onclick = function (e) { e.stopPropagation(); window.openLightbox(url); };

        const smazat = document.createElement("button");
        smazat.type = "button";
        smazat.title = "Odebrat fotku";
        smazat.className = "absolute -top-2 -right-2 w-6 h-6 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-500 shadow-sm flex items-center justify-center";
        smazat.innerHTML = '<i class="fa-solid fa-xmark text-xs"></i>';
        smazat.onclick = function (e) {
            e.stopPropagation();
            window.poptPhotos.splice(idx, 1);
            vykresliGalerii(galleryId, zoneId);
        };

        obal.appendChild(imgEl);
        obal.appendChild(smazat);
        gallery.appendChild(obal);
    });
}

window.handlePhoto = async function(input, galleryId, zoneId) {
    galleryId = galleryId || "photo-gallery";
    zoneId = zoneId || "photo-zone";

    window.poptPhotos = window.poptPhotos || [];
    const vybrane = Array.from(input.files || []);
    if (!vybrane.length) return;

    // Vstup od uživatele: co neprojde, o tom se musí dozvědět.
    const volno = window.MAX_FOTEK - window.poptPhotos.length;
    if (volno <= 0) {
        if (window.showToast) window.showToast("Víc fotek už ne",
            "Připojit můžeš nejvýš " + window.MAX_FOTEK + " fotek.", "info");
        input.value = "";
        return;
    }

    const povolene = ["image/jpeg", "image/png", "image/webp"];
    let odmitnutoTypem = 0, odmitnutoVelikosti = 0, nadLimit = 0;

    const kZpracovani = [];
    for (const file of vybrane) {
        if (!povolene.includes(file.type)) { odmitnutoTypem++; continue; }
        if (file.size > window.MAX_VELIKOST_FOTKY) { odmitnutoVelikosti++; continue; }
        if (kZpracovani.length >= volno) { nadLimit++; continue; }
        kZpracovani.push(file);
    }

    if (odmitnutoTypem) {
        window.showToast("Nepodporovaný formát",
            odmitnutoTypem + (odmitnutoTypem === 1 ? " soubor jsme přeskočili." : " souborů jsme přeskočili.")
            + " Připojit lze JPG, PNG nebo WEBP.", "error");
    }
    if (odmitnutoVelikosti) {
        window.showToast("Fotka je příliš velká",
            "Maximální velikost jedné fotky je 5 MB.", "error");
    }
    if (nadLimit) {
        window.showToast("Vešlo se jen několik fotek",
            "Připojit můžeš nejvýš " + window.MAX_FOTEK + " fotek.", "info");
    }

    for (const file of kZpracovani) {
        const zmenseny = await new Promise(function (resolve) {
            const reader = new FileReader();
            reader.onload = function (e) {
                const img = new Image();
                img.onload = function () {
                    const MAX = 800;
                    let w = img.width, h = img.height;
                    if (w > h) { if (w > MAX) { h = Math.round(h * MAX / w); w = MAX; } }
                    else { if (h > MAX) { w = Math.round(w * MAX / h); h = MAX; } }
                    const canvas = document.createElement("canvas");
                    canvas.width = w; canvas.height = h;
                    canvas.getContext("2d").drawImage(img, 0, 0, w, h);
                    // Překódováním přes plátno vzniká nový JPEG. Původní bajty
                    // se do úložiště nedostanou, ať v souboru bylo cokoliv.
                    resolve(canvas.toDataURL("image/jpeg", 0.8));
                };
                img.onerror = function () { resolve(null); };
                img.src = e.target.result;
            };
            reader.onerror = function () { resolve(null); };
            reader.readAsDataURL(file);
        });

        if (zmenseny) {
            window.poptPhotos.push({ base64: zmenseny.split(",")[1], mime: "image/jpeg" });
        } else {
            window.showToast("Fotku se nepodařilo načíst",
                "Soubor je nejspíš poškozený nebo to není obrázek.", "error");
        }
    }

    vykresliGalerii(galleryId, zoneId);
    input.value = "";   // ať jde stejný soubor vybrat znovu
};

window.appendChat = function(role, text, photos) {
    const box = document.getElementById("popt-chat-msgs");
    const d = document.createElement("div");
    if (role==="user") {
        d.className="poptavka-bubble-user text-sm font-medium";
        d.innerText = text;
        if (photos && photos.length > 0) {
            const grid = document.createElement("div");
            grid.className = "flex flex-wrap gap-2 mt-3";
            photos.forEach(p => {
                const img = document.createElement("img");
                // MIME přichází od uživatele (file.type). Do data: URL smí jen obrázek.
                const bezpecnyMime = ["image/jpeg","image/png","image/webp","image/gif"].includes(p.mime)
                    ? p.mime : "image/jpeg";
                img.src = "data:" + bezpecnyMime + ";base64," + p.base64;
                img.className = "w-16 h-16 object-cover rounded-lg border border-white/30 shadow-sm cursor-pointer hover:opacity-80 transition";
                img.onclick = (e) => { e.stopPropagation(); window.openLightbox(img.src); };
                grid.appendChild(img);
            });
            d.appendChild(grid);
        }
    }
    else {
        // Bezpečnostní varování ("POZOR, tohle není běžná oprava. 1. ... 2. ... 3. ...") má každý krok na vlastním řádku,
        // ať se v ohrožení dobře čte. Model někdy kroky pošle slepené do jednoho odstavce.
        if (/^POZOR, tohle není běžná oprava\./.test(String(text))) {
            text = String(text).replace(/[ \t]+(?=[1-9]\.\s)/g, "\n");
        }
        d.className="poptavka-bubble-ai text-sm flex items-start gap-3"; d.innerHTML='<div class="w-8 h-8 bg-remexo-500 rounded-full flex items-center justify-center text-white shrink-0 overflow-hidden"><img src="/borek-hlava.PNG" alt="Bořek" class="w-full h-full object-contain p-0.5"></div><div>' + window.escapeHtml(text).replace(/\n/g, "<br>") + '</div>';
    }
    box.appendChild(d); box.scrollTop=box.scrollHeight;
};

window.processPopt = async function(text) {
    const loading = document.getElementById("popt-loading");
    const replyArea = document.getElementById("popt-reply-area");
    loading.classList.remove("hidden"); replyArea.classList.add("hidden");
    const sp = 'Jsi Bořek, profesionální technik. Vytvoř zadání pro řemeslníka.\nODPOVÍDEJ PŘESNĚ V TOMTO JSON FORMÁTU BEZ DALŠÍHO TEXTU:\n{"status":"question","message":"otázka"} nebo {"status":"done","nazev":"titulek","kategorie":"POUZE JEDNA Z: Instalatérství, Elektrikář, Malíř, Tesař, Zámečník, Ostatní","popis":"popis","nalehavost":"Vysoká/Střední/Nízká","odhad_ceny":"cena Kč","rada":"rada"}';
    let parts = [{text}];
    if (window.poptPhotos && window.poptPhotos.length > 0) {
        window.poptPhotos.forEach(p => {
            parts.push({ inlineData: { mimeType: p.mime, data: p.base64 } });
        });
    }
    try {
        const raw = await window.callGeminiAPI(parts, 'poptavka', true);
        let clean = raw.replace(/```json/gi,"").replace(/```/g,"").trim();
        const s=clean.indexOf("{"), e=clean.lastIndexOf("}");
        if(s!==-1&&e!==-1) clean=clean.substring(s,e+1);
        const d = JSON.parse(clean);
        loading.classList.add("hidden");
        if(d.status==="question") { window.appendChat("ai",d.message.replace(/[*]/g,"")); replyArea.classList.remove("hidden"); document.getElementById("popt-reply").focus(); }
        else if(d.status==="done") {
            document.getElementById("r-nazev").innerText=d.nazev.replace(/[*]/g,"");
            document.getElementById("r-kat").innerText=d.kategorie.replace(/[*]/g,"");
            document.getElementById("r-nal").innerText=d.nalehavost.replace(/[*]/g,"");
            document.getElementById("r-cena").innerText=d.odhad_ceny.replace(/[*]/g,"");
            document.getElementById("r-popis").innerText=d.popis.replace(/[*]/g,"");
            if(d.rada&&d.rada.trim()){document.getElementById("popt-tip-text").innerText=d.rada.replace(/[*]/g,"");document.getElementById("popt-tip").classList.remove("hidden");}
            document.getElementById("popt-result").classList.remove("hidden");
            // Ať uživatel vidí, že fotky už nahrané má
            window.vykresliGalerii("photo-gallery-finalize", "photo-zone-finalize");
        }
    } catch(err) {
        loading.classList.add("hidden"); replyArea.classList.remove("hidden");
        // Tady se ztrácí zákazník uprostřed zakládání poptávky, tak mu řekneme,
        // co se stalo, a hlavně že o rozepsaný text nepřijde.
        if (err && err.pretizeno) {
            window.showToast("Bořek je zavalený",
                "Moc lidí se ptá naráz. Zkus to prosím za minutu, tvůj popis zůstal vyplněný.", "info");
        } else {
            window.showToast("Chyba AI", err.message, "error");
        }
    }
};

window.startAI = function() {
    const txt = document.getElementById("popt-input").value.trim();
    if(!txt && (!window.poptPhotos || window.poptPhotos.length === 0)){
        window.showToast("Chybí popis","Popiš závadu nebo nahraj fotku.","error");return;
    }
    document.getElementById("popt-form").classList.add("hidden");
    document.getElementById("popt-chat").classList.remove("hidden");
    window.poptHistoryText = txt || "Posílám fotografie k analýze.";
    window.appendChat("user",window.poptHistoryText,window.poptPhotos);
    window.processPopt(window.poptHistoryText);
};

window.replyAI = function() {
    const inp=document.getElementById("popt-reply");
    const txt=inp.value.trim(); if(!txt)return;
    window.appendChat("user",txt); window.poptHistoryText+="\nUpřesnění od uživatele: "+txt;
    inp.value=""; window.processPopt(window.poptHistoryText);
};

window.showFinalizeForm = function() {
    document.getElementById("btn-show-finalize").classList.add("hidden");
    document.getElementById("popt-finalize").classList.remove("hidden");
    document.getElementById("popt-finalize").scrollIntoView({behavior:"smooth"});
};

window.isNearBrno = async function(addressStr) {
    try {
        let resp = await fetch("https://nominatim.openstreetmap.org/search?format=json&q=" + encodeURIComponent(addressStr + ", Česká republika") + "&limit=1", { headers: { "Accept-Language": "cs" } });
        let geo = await resp.json();

        if (!geo || geo.length === 0) {
            const withoutNumber = addressStr.replace(/\d+\/?\d*[a-zA-Z]?\s*$/, "").trim();
            if (withoutNumber && withoutNumber !== addressStr) {
                resp = await fetch("https://nominatim.openstreetmap.org/search?format=json&q=" + encodeURIComponent(withoutNumber + ", Česká republika") + "&limit=1", { headers: { "Accept-Language": "cs" } });
                geo = await resp.json();
            }
        }

        if (!geo || geo.length === 0) return null;

        const lat = parseFloat(geo[0].lat), lon = parseFloat(geo[0].lon);
        // Oblast působnosti: Olomouc a okolí (do 35 km). Název funkce zůstal kvůli volání níže.
        const BRNO_LAT = 49.5938, BRNO_LON = 17.2509, R = 6371;
        const dLat = (lat - BRNO_LAT) * Math.PI / 180, dLon = (lon - BRNO_LON) * Math.PI / 180;
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(BRNO_LAT * Math.PI / 180) * Math.cos(lat * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
        const dist = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

        // Souřadnice si necháme pro mapu, ať se adresa nemusí dohledávat znovu.
        // Zaokrouhlení na tři desetinná místa je zhruba 100 m – pin ukáže
        // čtvrť, ne konkrétní dům.
        window._poslednioSouradnice = dist <= 35
            ? { lat: Math.round(lat * 1000) / 1000, lon: Math.round(lon * 1000) / 1000 }
            : null;

        return dist <= 35;
    } catch (e) { window._poslednioSouradnice = null; return null; }
};

window.publishRequest = async function(btnNode) {
    let orig = "Zveřejnit poptávku na Remexo";
    try {
        if(btnNode&&btnNode.tagName){orig=btnNode.innerHTML;btnNode.innerHTML='<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Zpracovávám...';btnNode.disabled=true;}

        // Pojistka pro případ, že by se sem někdo dostal oklikou –
        // hlavní kontrola probíhá už při otevření Nové poptávky
        const chybi = window.chybejiciUdajeProfilu ? window.chybejiciUdajeProfilu() : [];
        if(chybi.length > 0){
            window.showToast("Nejprve vyplň profil","Chybí: "+chybi.join(", ")+".","error");
            if(btnNode&&btnNode.tagName){btnNode.innerHTML=orig;btnNode.disabled=false;}
            return;
        }

        const getText=(id,def)=>{const el=document.getElementById(id);return el?el.innerText.trim():def;};
        const getValue=(id,def)=>{const el=document.getElementById(id);return el?el.value.trim():def;};
        const title=getText("r-nazev","Nová poptávka"),kat=getText("r-kat","Ostatní"),popis=getText("r-popis",""),nal=getText("r-nal","Střední"),cena=getText("r-cena","Dohodou");
        const street=getValue("f-street",""),city=getValue("f-city",""),phone=getValue("f-phone",""),timeframe=getValue("f-timeframe","Během několika dnů"),property=getValue("f-property","Byt"),parking=getValue("f-parking","Bezproblémové"),budget=getValue("f-budget","");

        const highlightError = (id) => { const el=document.getElementById(id); if(!el)return; el.focus(); el.style.borderColor="#ef4444"; el.style.boxShadow="0 0 0 3px rgba(239,68,68,0.18)"; setTimeout(()=>{el.style.borderColor="";el.style.boxShadow="";},3000); };

        if(!street||!city||!phone){ window.showToast("Chybí kontaktní údaje","Vyplň ulici, město a telefonní číslo.","error"); if(!street)highlightError("f-street"); else if(!city)highlightError("f-city"); else highlightError("f-phone"); if(btnNode&&btnNode.tagName){btnNode.innerHTML=orig;btnNode.disabled=false;} return; }
        if(street.length<5||!/[a-zA-ZáčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]/.test(street)||!/\d/.test(street)){ window.showToast("Neplatná adresa","Zadej ulici i číslo popisné.","error"); highlightError("f-street"); if(btnNode&&btnNode.tagName){btnNode.innerHTML=orig;btnNode.disabled=false;} return; }
        if(city.length<2||/\d/.test(city)){ window.showToast("Neplatné město","Zadej název města bez čísel.","error"); highlightError("f-city"); if(btnNode&&btnNode.tagName){btnNode.innerHTML=orig;btnNode.disabled=false;} return; }
        const phoneDigits = phone.replace(/[\s\-().]/g, "");
        if(!/^(\+420|00420)?\d{9}$/.test(phoneDigits)){ window.showToast("Neplatné telefonní číslo","Zadej platné české číslo (9 číslic), např. +420 731 573 644.","error"); highlightError("f-phone"); if(btnNode&&btnNode.tagName){btnNode.innerHTML=orig;btnNode.disabled=false;} return; }

        const nearBrno = await window.isNearBrno(street + ", " + city);
        if (nearBrno === false) { window.showToast("Mimo oblast působnosti","Momentálně fungujeme jen v Olomouci a okolí (do 35 km). Mrzí nás to!","error"); highlightError("f-city"); if(btnNode&&btnNode.tagName){btnNode.innerHTML=orig;btnNode.disabled=false;} return; }
        if (nearBrno === null) { window.showToast("Adresu se nepodařilo najít","Zkontroluj prosím ulici, číslo popisné a město a zkus to znovu.","error"); highlightError("f-street"); if(btnNode&&btnNode.tagName){btnNode.innerHTML=orig;btnNode.disabled=false;} return; }

        // Telefon a ulice do popisu nepatří – putují do chráněné tabulky.
        // V popisu zůstane jen město, aby šla poptávka umístit na mapu.
        const detailInfo = ["📍 "+city,"📅 Termín: "+timeframe,"🏠 Typ objektu: "+property,"🚗 Parkování: "+parking,...(budget?["💰 Rozpočet: "+budget]:[])].join('\n');
        let finalPopis=popis+"\n\n---\n📋 DOPLŇUJÍCÍ INFORMACE:\n"+detailInfo;
        
        // Fotky se do popisu NEVKLÁDAJÍ. Nahrají se do Storage až po založení
        // poptávky (potřebujeme její id do cesty) a do popisu se doplní odkaz.

        let sbId=null;
        if(window.sb&&window.APP_USER){
            const cName=document.getElementById("user-name").textContent||"Zákazník";
            const {data,error}=await window.sb.from("requests").insert({customer_id:window.APP_USER.id,customer_name:cName,title,category:kat,description:finalPopis,urgency:nal,price_estimate:cena,status:"waiting",mesto:city,lat:(window._poslednioSouradnice||{}).lat||null,lon:(window._poslednioSouradnice||{}).lon||null}).select();
            if(!error&&data&&data.length>0){
                sbId=data[0].id;
                // Fotky do Storage: cesta je <id poptavky>/<poradi>.jpg,
                // podle ní pak přístupová pravidla poznají, komu je ukázat.
                if (window.poptPhotos && window.poptPhotos.length > 0) {
                    const odkazy = await window.nahrajFotkyPoptavky(sbId, window.poptPhotos);
                    if (odkazy.length) {
                        const popisSFotkami = finalPopis + odkazy.map(c => "\n||FOTO||" + c).join("");
                        await window.sb.from("requests").update({ description: popisSFotkami }).eq("id", sbId);
                        finalPopis = popisSFotkami;
                    }
                }

                const {error:chybaKontaktu}=await window.sb.from("poptavka_kontakt").insert({
                    request_id: sbId, telefon: phone, ulice: street, mesto: city
                });
                if(chybaKontaktu){
                    window.showToast("Kontakt se nepodařilo uložit", "Řemeslník by se k tobě nedovolal. Zkontroluj poptávku v Moje poptávky.", "error");
                }
            }
        }
        if (!window.STATE) window.STATE = { requests: [], craftJobs: [], marketRequests: [] };
        if (!window.STATE.requests) window.STATE.requests = [];
        const tedPoptavka=new Date().toISOString();
        window.STATE.requests.unshift({sbId,title,kat,popis:finalPopis,vytvoreno:tedPoptavka,time:window.formatDatumCas(tedPoptavka),status:"waiting",pocetNabidek:0});
        if(window.refreshRequestsList)window.refreshRequestsList(); if(window.refreshDashboard)window.refreshDashboard(); window.poptHistoryText=""; window.poptPhotos=[];
        
        ["popt-input","f-street","f-city","f-phone","f-budget"].forEach(id=>{const el=document.getElementById(id);if(el)el.value="";});
        document.getElementById("popt-chat-msgs").innerHTML=""; 
        const gallery = document.getElementById("photo-gallery");
        if(gallery) { gallery.innerHTML=""; gallery.classList.add("hidden"); }
        const pz=document.getElementById("photo-zone");if(pz){pz.classList.remove("hidden");}
        ["popt-result","popt-tip","popt-chat","popt-finalize"].forEach(id=>{const el=document.getElementById(id);if(el)el.classList.add("hidden");});
        document.getElementById("btn-show-finalize").classList.remove("hidden"); document.getElementById("popt-form").classList.remove("hidden");
        if(btnNode&&btnNode.tagName){btnNode.innerHTML=orig;btnNode.disabled=false;}
        window.showToast("Poptávka zveřejněna! 🎉","Nabídky od řemeslníků uvidíš v sekci Moje poptávky.","success");
        window.goTab("requests","Moje poptávky");
    } catch(err) { window.showToast("Chyba","Nastala chyba: "+err.message,"error"); if(btnNode&&btnNode.tagName){btnNode.innerHTML=orig;btnNode.disabled=false;} }
};

// Najde poptávku podle jejího ID (ne podle pořadí v seznamu – to se mění filtrováním)
window.najdiPoptavku = function(id) {
    const data = Array.isArray(window.STATE?.marketRequests) ? window.STATE.marketRequests : [];
    return data.find(r => String(r.id) === String(id)) || null;
};

// VYLEPŠENÍ 2: Kontrola, jestli má řemeslník profil, než pošle nabídku
// Popis poptávky bez kontaktních údajů – pro řemeslníky, kteří ještě nemají zakázku přidělenou
// Vlídná výzva nad Tržištěm – nezavírá dveře, jen říká, co chybí k reakci
window.vyzvaKProfilu = function() {
    const chybi = window.chybejiciUdajeProfilu ? window.chybejiciUdajeProfilu() : [];
    if (chybi.length === 0) return "";
    return '<div class="mb-6 p-5 rounded-3xl border-2 border-remexo-500/40 bg-remexo-50 dark:bg-remexo-500/10 flex flex-col sm:flex-row sm:items-center gap-4">'
        + '<div class="w-12 h-12 rounded-2xl bg-remexo-500 text-white flex items-center justify-center shrink-0 shadow-lg shadow-remexo-500/30"><i class="fa-solid fa-user-pen text-lg"></i></div>'
        + '<div class="flex-1 min-w-0">'
        + '<p class="font-extrabold dark:text-white leading-tight">Ještě krůček a můžeš reagovat</p>'
        + '<p class="text-sm text-slate-600 dark:text-slate-300 mt-1">Poptávky si můžeš prohlížet i teď. Abys mohl poslat nabídku, doplň: <strong>' + chybi.join(", ") + '</strong>.</p>'
        + '</div>'
        + '<button onclick="window.goTab(\'profile\',\'Můj profil\')" class="shrink-0 bg-remexo-500 hover:bg-remexo-600 text-white px-6 py-3 rounded-xl font-bold text-sm transition shadow-md hover:scale-105">Doplnit profil</button>'
        + '</div>';
};

window.popisBezKontaktu = function(popis) {
    // Pojistka: kdyby sem přišel popis i s daty fotek, odřízneme je
    let text = popis || "";
    if (text.includes("||PHOTO||")) text = window.extractPhotoFromDesc(text).desc || "";
    if (!text.includes("---")) return text;

    const casti = text.split("---");
    const hlavni = (casti[0] || "").trim();
    const zbytek = (casti[1] || "").replace("📋 DOPLŇUJÍCÍ INFORMACE:", "").trim();

    const radky = zbytek.split(/\r?\n/).map(r => r.trim()).filter(Boolean)
        .filter(r => !r.startsWith("📞"))          // telefon pryč
        .map(r => {
            if (r.startsWith("📍")) {              // z adresy zůstane jen město
                const c = r.split(",");
                const mesto = (c.length > 1 ? c[c.length - 1].trim() : r).replace(/^📍\s*(Adresa:\s*)?/, "").trim();
                return "📍 " + mesto;
            }
            return r;
        });

    return hlavni + (radky.length ? "\n\n📋 DOPLŇUJÍCÍ INFORMACE:\n" + radky.join("\n") : "");
};

// Pole poptávky se ukládají tak, jak je zákazník vidí na obrazovce, tedy někdy VELKÝMI PÍSMENY.
// V okně s nabídkou je vrátíme do normální podoby ("ORIENTAČNĚ OD 1 000 DO 2 500 KČ" -> "Orientačně od 1 000 do 2 500 Kč").
window.zjemniVelkaPismena = function(t) {
    t = String(t == null ? "" : t).trim();
    if (t.length <= 3 || t !== t.toUpperCase() || t === t.toLowerCase()) return t;
    t = t.charAt(0) + t.slice(1).toLowerCase();
    return t.replace(/(^|[^A-Za-zÀ-ž])kč(?![A-Za-zÀ-ž])/g, "$1Kč");
};

// Popis poptávky rozdělíme na vlastní text a jednotlivé údaje (místo, termín, typ objektu, parkování, rozpočet).
// Telefon a ulice se odřežou už v popisBezKontaktu.
window.rozloztPopisPoptavky = function(popis) {
    const bezKontaktu = window.popisBezKontaktu ? window.popisBezKontaktu(popis) : (popis || "");
    const znacka = "📋 DOPLŇUJÍCÍ INFORMACE:";
    const i = bezKontaktu.indexOf(znacka);
    const hlavni = (i >= 0 ? bezKontaktu.slice(0, i) : bezKontaktu).trim();
    const radky = i >= 0
        ? bezKontaktu.slice(i + znacka.length).split(/\r?\n/).map(r => r.trim()).filter(Boolean)
        : [];
    const TYPY = [
        { re: /^📍\uFE0F?\s*(?:Adresa:\s*)?/, popisek: "Místo", ikona: "fa-location-dot" },
        { re: /^📅\uFE0F?\s*Termín:\s*/, popisek: "Termín", ikona: "fa-calendar-days" },
        { re: /^🏠\uFE0F?\s*Typ objektu:\s*/, popisek: "Typ objektu", ikona: "fa-house" },
        { re: /^🚗\uFE0F?\s*Parkování:\s*/, popisek: "Parkování", ikona: "fa-car" },
        { re: /^💰\uFE0F?\s*Rozpočet:\s*/, popisek: "Rozpočet", ikona: "fa-coins" }
    ];
    const fakta = radky.map(r => {
        for (const t of TYPY) {
            if (t.re.test(r)) return { popisek: t.popisek, ikona: t.ikona, hodnota: r.replace(t.re, "").replace(/^📍\uFE0F?\s*/, "").trim() };
        }
        return { popisek: "Další informace", ikona: "fa-circle-info", hodnota: r };
    }).filter(f => f.hodnota);
    return { hlavni, fakta };
};

window.openOfferModal = function(id) {
    const chybiVProfilu = window.chybejiciUdajeProfilu ? window.chybejiciUdajeProfilu() : [];
    if (chybiVProfilu.length > 0) {
        window.showToast("Nejprve vyplň profil", "Než začneš posílat nabídky, doplň: " + chybiVProfilu.join(", ") + ".", "error");
        window.goTab("profile", "Můj profil");
        return;
    }

    if (window.uzJsemNabidl && window.uzJsemNabidl(id)) {
        const stav = window.stavMeNabidky(id);
        window.showToast(
            "Nabídku jsi už poslal",
            stav === "accepted" ? "Tuto zakázku už máte přidělenou." : "Nabídka čeká na rozhodnutí zákazníka.",
            "info"
        );
        return;
    }

    const req=window.najdiPoptavku(id);if(!req)return;
    document.getElementById("co-req-id").value=req.id;
    document.getElementById("co-req-title").value=req.title;
    document.getElementById("co-title").innerText=req.title;

    // Štítky: kategorie a naléhavost (barva podle naléhavosti)
    document.getElementById("co-cat").innerText=window.zjemniVelkaPismena(req.category||"Ostatní");
    const nalehavost=window.zjemniVelkaPismena(req.urgency||"Střední");
    const urgEl=document.getElementById("co-urg");
    urgEl.innerText="Naléhavost: "+nalehavost;
    urgEl.className="cof-stitek "+({"vysoká":"cof-urg-vysoka","nízká":"cof-urg-nizka"}[nalehavost.toLowerCase()]||"cof-urg-stredni");

    // Popis zvlášť, údaje o poptávce zvlášť (jako přehledné dlaždice)
    const extracted=window.extractPhotoFromDesc(req.description);
    const rozlozeny=window.rozloztPopisPoptavky(extracted.desc);
    const descEl=document.getElementById("co-desc");
    descEl.innerHTML=window.escapeHtml(rozlozeny.hlavni).replace(/\n/g,"<br>");
    descEl.classList.toggle("hidden",!rozlozeny.hlavni);

    let vzdalenost=null;
    try { vzdalenost=window.formatVzdalenost&&window.formatVzdalenost(window.vzdalenostPoptavky(req)); } catch(e) {}
    const fakta=rozlozeny.fakta.map(f => (f.popisek==="Místo"&&vzdalenost) ? Object.assign({},f,{hodnota:f.hodnota+" · "+vzdalenost+" od tebe"}) : f);
    const faktaEl=document.getElementById("co-fakta");
    faktaEl.innerHTML=fakta.map(f => '<div class="cof-fakt"><span class="cof-fakt-popisek"><i class="fa-solid '+f.ikona+'"></i> '+window.escapeHtml(f.popisek)+'</span><span class="cof-fakt-hodnota">'+window.escapeHtml(f.hodnota)+'</span></div>').join("");
    faktaEl.classList.toggle("hidden",fakta.length===0);

    // Cena: předvyplníme odhadem zákazníka a řekneme to nahlas
    const odhad=window.zjemniVelkaPismena(req.price_estimate||"");
    document.getElementById("co-price").value=odhad||"Dohodou";
    const odhadEl=document.getElementById("co-odhad");
    if(odhadEl) odhadEl.classList.toggle("hidden",!odhad);

    document.getElementById("co-msg").value='Dobrý den, mám zájem o vaši zakázku "' + req.title + '". Mám čas a vybavení, mohu pomoci.';

    // Zákazník už jednou odmítl: řekneme proč a kolik pokusů zbývá
    const upozorneni=document.getElementById("co-notice");
    if(upozorneni){
        if(window.stavMeNabidky&&window.stavMeNabidky(req.id)==="rejected"){
            const duvod=window.duvodOdmitnutiMojeNabidky?window.duvodOdmitnutiMojeNabidky(req.id):"";
            const zbyva=(window.MAX_POKUSU||2)-(window.pocetPokusu?window.pocetPokusu(req.id):1);
            upozorneni.innerHTML='<strong>Tvoje předchozí nabídka byla odmítnuta'+(duvod?', z důvodu: '+window.escapeHtml(duvod):'')+'.</strong> Můžeš poslat opravenou nabídku'+(zbyva<=1?' – je to tvůj poslední pokus.':'.');
            upozorneni.classList.remove("hidden");
        } else {
            upozorneni.classList.add("hidden");
            upozorneni.innerHTML="";
        }
    }

    const photoWrap = document.getElementById("co-photo-wrap");
    const vsechnyFotky = (extracted.soubory || []).length + (extracted.photos || []).length;
    if (vsechnyFotky > 0) {
        photoWrap.innerHTML = '<div class="grid grid-cols-2 sm:grid-cols-3 gap-2">'
            + (extracted.soubory || []).map(c => window.fotkaMisto(c)).join("")
            + '</div>';
        const grid2 = photoWrap.querySelector('div');
        (extracted.photos || []).forEach(p => {
            const img = document.createElement("img");
            img.src = "data:" + p.mime + ";base64," + p.photo;
            img.className = window.FOTKA_TRIDY;
            img.onclick = () => window.openLightbox(img.src);
            grid2.appendChild(img);
        });
        photoWrap.classList.remove("hidden");   // dřív zůstávalo skryté, fotky se v okně neukázaly
        window.doplnFotky(photoWrap);
    } else {
        photoWrap.classList.add("hidden");
        photoWrap.innerHTML = "";
    }

    const modal=document.getElementById("craftsman-offer-modal");
    const telo=modal.querySelector(".cof-telo"); if(telo) telo.scrollTop=0;
    modal.classList.remove("hidden");void modal.offsetWidth;modal.classList.add("opacity-100");
};

window.closeOfferModal = function() {
    const modal=document.getElementById("craftsman-offer-modal");
    if(modal){modal.classList.remove("opacity-100");setTimeout(()=>modal.classList.add("hidden"),300);}
};

window.submitCraftsmanOffer = async function() {
    const btn=document.getElementById("co-submit-btn"); const orig=btn.innerHTML;
    const requestId=document.getElementById("co-req-id").value; const title=document.getElementById("co-req-title").value;
    const price=document.getElementById("co-price").value.trim(); const msg=document.getElementById("co-msg").value.trim();
    if(!msg){window.showToast("Chybí zpráva","Napište zákazníkovi alespoň krátkou zprávu.","error");return;}
    if(!window.sb||!window.APP_USER){window.showToast("Nepřihlášen","Musíš se nejprve přihlásit.","error");return;}
    btn.innerHTML='<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Odesílám...';btn.disabled=true;
    try {
        const jmenoRemeslnika = document.getElementById("user-name").innerText;
        const predchoziStav = window.stavMeNabidky ? window.stavMeNabidky(requestId) : null;

        // Zakázku už mezitím mohl někdo dostat – ověříme si to čerstvě z databáze
        const { data: aktualni, error: chybaCteni } = await window.sb.from("requests")
            .select("status, customer_id").eq("id", requestId).maybeSingle();
        if (!chybaCteni && !aktualni) {
            // Zákazník poptávku mezitím smazal (nebo už není volná): řádek nevidíme, databáze by vložení odmítla
            window.showToast("Poptávka už není k dispozici", "Zákazník ji mezitím smazal nebo ji dostal jiný řemeslník. Seznam se obnoví.", "info");
            btn.innerHTML=orig;btn.disabled=false;
            window.closeOfferModal();
            if (window.loadMarketFromDB) window.loadMarketFromDB();
            return;
        }
        if (aktualni && aktualni.customer_id && aktualni.customer_id === window.APP_USER.id) {
            window.showToast("Na vlastní poptávku to nejde", "Tuhle poptávku jsi zadal ty. Nabídku jí může poslat jen řemeslník z jiného účtu.", "info");
            btn.innerHTML=orig;btn.disabled=false;
            window.closeOfferModal();
            return;
        }
        if (aktualni && aktualni.status !== "waiting") {
            window.showToast("Zakázka už není volná", "Zákazník si mezitím vybral jiného řemeslníka.", "info");
            btn.innerHTML=orig;btn.disabled=false;
            window.closeOfferModal();
            if (window.loadMarketFromDB) window.loadMarketFromDB();
            return;
        }

        let novyPocetPokusu = 1;
        let error;
        if (predchoziStav === "rejected") {
            novyPocetPokusu = (window.pocetPokusu ? window.pocetPokusu(requestId) : 1) + 1;
            if (novyPocetPokusu > window.MAX_POKUSU) {
                window.showToast("Další pokus už nelze poslat", "U jedné poptávky můžeš zkusit nabídku nejvýše " + window.MAX_POKUSU + "×.", "error");
                btn.innerHTML=orig;btn.disabled=false;
                window.closeOfferModal();
                return;
            }
            // Zákazník nás minule odmítl – nabídku přepíšeme novou místo zakládání další
            ({ error } = await window.sb.from("offers")
                .update({ message: msg, price: price||"Dohodou", status: "pending", craftsman_name: jmenoRemeslnika, pokusy: novyPocetPokusu })
                .eq("request_id", requestId).eq("craftsman_id", window.APP_USER.id));
        } else {
            ({ error } = await window.sb.from("offers")
                .insert({request_id:requestId,craftsman_id:window.APP_USER.id,craftsman_name:jmenoRemeslnika,message:msg,price:price||"Dohodou",status:"pending"}));
        }

        if(error){
            // 23505 = databáze odmítla druhou nabídku na tutéž poptávku
            if(error.code === "23505"){
                if(window._mojeNabidky) window._mojeNabidky.set(String(requestId), { stav: "pending", pokusy: novyPocetPokusu });
                window.showToast("Nabídku jsi už poslal","Na jednu poptávku lze reagovat jen jednou.","info");
                btn.innerHTML=orig;btn.disabled=false;
                window.closeOfferModal();
                return;
            }
            throw error;
        }
        if(window._mojeNabidky) window._mojeNabidky.set(String(requestId), { stav: "pending", pokusy: novyPocetPokusu });
        btn.innerHTML='<i class="fa-solid fa-check mr-2"></i>Odesláno!';
        btn.className=btn.className.replace("bg-remexo-500 hover:bg-remexo-600","bg-green-500");
        window.showToast("Nabídka odeslána! 🎉","Jakmile ji zákazník přijme, otevře se ti chat.","success");
        const ted=new Date().toISOString();
        window.STATE.craftJobs = window.STATE.craftJobs.filter(j => String(j.requestId) !== String(requestId));
        window.STATE.craftJobs.push({title,requestId,status:"pending",vytvoreno:ted,time:window.formatDatumCas(ted)});
        window.refreshCraftsmanJobs();
        // Do chatu se dostane až ve chvíli, kdy zákazník nabídku přijme
        setTimeout(()=>{window.closeOfferModal();btn.innerHTML=orig;btn.disabled=false;btn.className=btn.className.replace("bg-green-500","bg-remexo-500 hover:bg-remexo-600");window.goTab("jobs","Moje práce");},1000);
    } catch(e){
        btn.innerHTML=orig;btn.disabled=false;
        if (e && (e.code === "42501" || /row-level security/i.test(e.message || ""))) {
            // Databáze nabídku odmítla: buď se změnilo přihlášení (jiné okno), nebo poptávka už není k dispozici
            let jinyUcet = false;
            try { const { data: u } = await window.sb.auth.getUser(); jinyUcet = !!(u && u.user && window.APP_USER && u.user.id !== window.APP_USER.id); } catch(_) {}
            window.showToast("Nabídku se nepodařilo odeslat",
                jinyUcet ? "V jiném okně jsi přihlášený pod jiným účtem. Načti stránku znovu (F5)."
                         : "Poptávka už není dostupná, nebo na ni nemůžeš reagovat. Seznam se obnoví.", "error");
            window.closeOfferModal();
            if (window.loadMarketFromDB) window.loadMarketFromDB();
            return;
        }
        window.showToast("Chyba odesílání",e.message,"error");
    }
};

window.loadOffersForRequest = async function(requestId, requestTitle) {
    if(!window.sb)return;

    // U přidělené nebo dokončené zakázky se už další nabídky přijímat nedají
    const { data: poptavka } = await window.sb.from("requests")
        .select("status").eq("id", requestId).maybeSingle();
    const jeUzavrena = !!(poptavka && poptavka.status !== "waiting");
    const stavHtml = (o) => '<div class="text-center text-sm font-bold text-slate-400 py-3 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">'
        + (o.status === "accepted" ? "✅ Tuto nabídku jsi přijal"
            : (poptavka && poptavka.status === "done" ? "Zakázka je dokončená" : "Zakázka je už přidělená"))
        + '</div>';

    const {data:offers}=await window.sb.from("offers").select("*").eq("request_id",requestId).neq("status", "rejected").order("created_at",{ascending:false});
    
    // Hodnocení řemeslníků – zákazník podle nich vybírá
    const hodnoceniPodleId = {};
    try {
        const ids = (offers||[]).map(o=>o.craftsman_id).filter(Boolean);
        if (ids.length) {
            const { data: vsechna } = await window.sb.from("hodnoceni")
                .select("craftsman_id, hvezdicky").in("craftsman_id", ids);

            // Odznak ověření: bez něj by ověřování řemeslníků nemělo
            // pro zákazníka žádný smysl, protože by ho nikde neviděl.
            const { data: overeni } = await window.sb
                .from("public_profiles").select("id, overeno").in("id", ids);
            window._overeniRemeslniku = {};
            (overeni || []).forEach(p => { window._overeniRemeslniku[p.id] = !!p.overeno; });
            (vsechna||[]).forEach(h => {
                const k = String(h.craftsman_id);
                if (!hodnoceniPodleId[k]) hodnoceniPodleId[k] = { soucet: 0, pocet: 0 };
                hodnoceniPodleId[k].soucet += (h.hvezdicky || 0);
                hodnoceniPodleId[k].pocet += 1;
            });
        }
    } catch(e) {}

    const hodnoceniHtml = (craftsmanId) => {
        const h = hodnoceniPodleId[String(craftsmanId)];
        if (!h || !h.pocet) return '<span class="nab-rating nab-rating-novy">Nový na Remexu</span>';
        const prumer = (h.soucet / h.pocet).toFixed(1);
        return '<span class="nab-rating">⭐ ' + prumer
            + ' <span class="nab-rating-pocet">(' + h.pocet + ' hodnocení)</span></span>';
    };

    document.getElementById("offers-modal-title").innerText=requestTitle;
    const modalList=document.getElementById("offers-modal-list");
    
    if(!offers||offers.length===0){
        modalList.innerHTML='<div class="text-center text-slate-400 py-12"><i class="fa-solid fa-inbox text-4xl mb-4 block"></i><p>Zatím žádné aktivní nabídky.</p></div>';
    } else {
        // Nad kartami: kolik nabídek je a co se stane po přijetí
        const pocetNabidek = offers.length;
        const slovoNabidek = pocetNabidek === 1 ? "nabídka" : (pocetNabidek <= 4 ? "nabídky" : "nabídek");
        const hlavickaNabidek = '<div class="nab-top"><p class="nab-count">' + pocetNabidek + ' ' + slovoNabidek + '</p>'
            + (jeUzavrena ? '' : '<p class="nab-tip">' + (pocetNabidek > 1
                ? 'Po přijetí jedné nabídky se otevře chat s řemeslníkem a ostatní nabídky se uzavřou.'
                : 'Po přijetí nabídky se otevře chat s řemeslníkem.') + '</p>')
            + '</div>';
        modalList.innerHTML=hlavickaNabidek + offers.map(o=>{
            // Zprávu i jméno píše řemeslník – do stránky nesmí syrové
            const bezpJmeno = window.escapeHtml(o.craftsman_name || "Řemeslník");
            // Odznak ověření vedle jména - hlavní důvod, proč ověřování vůbec děláme
            const odznakOvereni = (window._overeniRemeslniku || {})[o.craftsman_id]
                ? '<span title="Ověřený řemeslník" class="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider bg-green-100 dark:bg-green-500/15 text-green-700 dark:text-green-400 px-2 py-0.5 rounded-md ml-2 align-middle"><i class="fa-solid fa-circle-check"></i> Ověřen</span>'
                : '';
            const bezpZprava = window.escapeHtml(o.message || "").replace(/\n/g, "<br>");
            const bezpCena = window.escapeHtml(o.price || "Dohodou");
            const datumNabidky = new Date(o.created_at).toLocaleDateString("cs");
            const zpravaHtml = bezpZprava
                ? '<div class="nab-sekce"><span class="nab-lbl">Zpráva od řemeslníka</span><p class="nab-msg">' + bezpZprava + '</p></div>'
                : '';
            const tlacitka = jeUzavrena ? stavHtml(o)
                : '<div class="nab-akce">'
                    + '<button data-title="' + window.escapeHtml(requestTitle||"") + '" onclick="window.rejectOffer(this, ' + o.id + ',' + requestId + ', this.dataset.title)" class="nab-btn nab-btn-ne">Odmítnout</button>'
                    + '<button data-jmeno="' + window.escapeHtml(o.craftsman_name||"") + '" onclick="window.acceptOffer(' + o.id + ',' + requestId + ', this.dataset.jmeno); window.closeOffersModal();" class="nab-btn nab-btn-ano"><i class="fa-solid fa-check"></i> Přijmout nabídku</button>'
                + '</div>';
            return '<div class="nab-karta">'
                + '<div class="nab-hlava" onclick="window.openPublicProfile(\'' + o.craftsman_id + '\')">'
                    + '<img id="offer-av-' + o.id + '" src="https://api.dicebear.com/7.x/avataaars/svg?seed=' + encodeURIComponent(o.craftsman_name || '') + '&backgroundColor=0f172a" class="nab-av" alt="">'
                    + '<div class="nab-kdo">'
                        + '<p class="nab-jmeno">' + bezpJmeno + '</p>'
                        + '<div class="nab-radek">' + odznakOvereni + hodnoceniHtml(o.craftsman_id) + '</div>'
                        + '<div class="nab-radek nab-datum">Nabídka z ' + datumNabidky + '</div>'
                    + '</div>'
                    + '<span class="nab-profil">Profil <i class="fa-solid fa-chevron-right"></i></span>'
                + '</div>'
                + '<div class="nab-cena"><span class="nab-lbl">Cena</span><span class="nab-cena-hodnota' + ((o.price || "").length > 16 ? ' nab-cena-dlouha' : '') + '">' + bezpCena + '</span></div>'
                + zpravaHtml
                + tlacitka
            + '</div>';
        }).join("");
    }
    // Skutečné profilovky doplníme až po vykreslení, ať se okno neotevírá pomalu
    (offers||[]).forEach(async o => {
        if (!o.craftsman_id || !window.getUserAvatar) return;
        const url = await window.getUserAvatar(o.craftsman_id, o.craftsman_name, "0f172a");
        const img = document.getElementById("offer-av-" + o.id);
        if (img) img.src = url;
    });

    const modal=document.getElementById("offers-modal");modal.classList.remove("hidden");void modal.offsetWidth;modal.classList.add("opacity-100");
};

// === DŮVOD ODMÍTNUTÍ NABÍDKY ===
// Zákazník při odmítnutí vybírá důvod z nabídky, řemeslník ho pak uvidí.
// Kódy musí odpovídat omezení offers_duvod_odmitnuti_check v databázi (nabidky_v1.sql).
window.DUVODY_ODMITNUTI = [
    { kod: "cena", zakaznik: "Cena je pro mě příliš vysoká", remeslnik: "cena je pro zákazníka příliš vysoká" },
    { kod: "termin", zakaznik: "Nevyhovuje mi termín", remeslnik: "zákazníkovi nevyhovuje termín" },
    { kod: "jiny_remeslnik", zakaznik: "Vybral jsem jiného řemeslníka", remeslnik: "zákazník vybral jiného řemeslníka" },
    { kod: "nepotrebuji", zakaznik: "Už to nepotřebuji nebo jsem to vyřešil jinak", remeslnik: "zákazník už práci nepotřebuje nebo ji vyřešil jinak" },
    { kod: "jine", zakaznik: "Jiný důvod", remeslnik: "zákazník uvedl jiný důvod" }
];

// Text důvodu pro řemeslníka. Neznámý kód (nebo žádný) vrátí prázdný řetězec.
window.textDuvoduProRemeslnika = function(kod) {
    const d = (window.DUVODY_ODMITNUTI || []).find(x => x.kod === kod);
    return d ? d.remeslnik : "";
};

// Hláška pro řemeslníka: "Nabídka ... byla odmítnuta, z důvodu: ..."
window.hlaskaOdmitnuti = function(nazev, duvod, mohuZkusitZnovu) {
    const t = window.textDuvoduProRemeslnika(duvod);
    let s = t
        ? "Nabídka" + (nazev ? " na „" + nazev + "“" : "") + " byla odmítnuta, z důvodu: " + t + "."
        : "Zákazník odmítl tvoji nabídku" + (nazev ? " na: " + nazev : "") + ".";
    if (mohuZkusitZnovu) s += " Můžeš poslat novou nabídku.";
    return s;
};

window._zajistiModalOdmitnuti = function() {
    let m = document.getElementById("odmitnuti-modal");
    if (m) return m;
    m = document.createElement("div");
    m.id = "odmitnuti-modal";
    m.className = "hidden fixed inset-0 z-[300] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm opacity-0 transition-opacity duration-300";
    m.innerHTML = '<div class="bg-white dark:bg-[#0f172a] rounded-[2rem] shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-md p-8">'
        + '<div class="w-14 h-14 bg-red-100 dark:bg-red-500/20 text-red-500 rounded-full flex items-center justify-center text-2xl mb-5"><i class="fa-solid fa-circle-xmark"></i></div>'
        + '<h3 class="text-xl font-black dark:text-white mb-2">Proč nabídku odmítáš?</h3>'
        + '<p class="text-sm text-slate-500 dark:text-slate-400 mb-5">Vyber důvod. Řemeslník ho uvidí, aby věděl, proč nabídka neuspěla.</p>'
        + '<div id="odmitnuti-moznosti" class="flex flex-col gap-2 mb-6"></div>'
        + '<div class="flex gap-3">'
        + '<button type="button" id="odmitnuti-zpet" class="flex-1 py-3.5 rounded-xl font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition">Zpět</button>'
        + '<button type="button" id="odmitnuti-potvrdit" disabled class="flex-1 bg-red-500 hover:bg-red-600 text-white py-3.5 rounded-xl font-bold transition opacity-50 cursor-not-allowed">Odmítnout</button>'
        + '</div></div>';
    document.body.appendChild(m);
    return m;
};

window.zavritOdmitnuti = function() {
    const m = document.getElementById("odmitnuti-modal");
    if (!m) return;
    m.classList.remove("opacity-100");
    setTimeout(() => m.classList.add("hidden"), 250);
};

// Okno s výběrem důvodu. Tlačítko "Odmítnout" jde použít až po výběru.
// akce(kodDuvodu) se zavolá po potvrzení.
window._otevritOdmitnuti = function(akce) {
    const m = window._zajistiModalOdmitnuti();
    const seznam = m.querySelector("#odmitnuti-moznosti");
    const potvrdit = m.querySelector("#odmitnuti-potvrdit");
    const zpet = m.querySelector("#odmitnuti-zpet");
    const ZAKLAD = "w-full text-left px-4 py-3 rounded-xl border-2 text-sm font-bold transition ";
    const NEVYBRANO = "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800";
    const VYBRANO = "border-remexo-500 bg-remexo-500/10 text-remexo-600 dark:text-white";
    let vybrany = null;

    const zamknout = () => { potvrdit.disabled = true; potvrdit.classList.add("opacity-50", "cursor-not-allowed"); };
    const odemknout = () => { potvrdit.disabled = false; potvrdit.classList.remove("opacity-50", "cursor-not-allowed"); };

    seznam.innerHTML = "";
    window.DUVODY_ODMITNUTI.forEach(d => {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.kod = d.kod;
        b.textContent = d.zakaznik;
        b.className = ZAKLAD + NEVYBRANO;
        b.onclick = () => {
            vybrany = d.kod;
            seznam.querySelectorAll("button").forEach(x => { x.className = ZAKLAD + (x === b ? VYBRANO : NEVYBRANO); });
            odemknout();
        };
        seznam.appendChild(b);
    });

    potvrdit.textContent = "Odmítnout";
    zamknout();
    zpet.onclick = () => window.zavritOdmitnuti();
    potvrdit.onclick = async () => {
        if (!vybrany) return;
        potvrdit.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>';
        zamknout();
        try {
            await akce(vybrany);
        } finally {
            potvrdit.textContent = "Odmítnout";
            if (vybrany) odemknout();
        }
    };

    m.classList.remove("hidden");
    void m.offsetWidth;
    m.classList.add("opacity-100");
};

window.rejectOffer = function(btnNode, offerId, requestId, requestTitle) {
    if (!window.sb) return;
    window._otevritOdmitnuti(async (duvod) => {
        try {
            let { error: chybaOdmitnuti } = await window.sb.from("offers")
                .update({ status: "rejected", duvod_odmitnuti: duvod }).eq("id", offerId);
            if (chybaOdmitnuti && /duvod_odmitnuti/.test(chybaOdmitnuti.message || "")) {
                // Databáze ještě nemá nový sloupec (nabidky_v1.sql): odmítnutí proběhne bez důvodu
                console.warn("Sloupec duvod_odmitnuti v databázi chybí, odmítám bez důvodu.");
                ({ error: chybaOdmitnuti } = await window.sb.from("offers")
                    .update({ status: "rejected" }).eq("id", offerId));
            }
            if (chybaOdmitnuti) {
                window.showToast("Nepodařilo se odmítnout nabídku", chybaOdmitnuti.message || "Zkus to prosím znovu.", "error");
                return;
            }
            window.zavritOdmitnuti();
            window.showToast("Nabídka odmítnuta", "Řemeslník uvidí důvod, který jsi zvolil.", "info");
            window.loadOffersForRequest(requestId, requestTitle);
        } catch(e) {
            window.showToast("Chyba", "Nepodařilo se odmítnout nabídku.", "error");
        }
    });
};

window.acceptOffer = async function(offerId, requestId, craftsmanName) {
    if(!window.sb)return;

    // Dvojklik na "Přijmout" jinak spustí celý postup dvakrát naráz
    if (window._prijimamNabidku) return;
    window._prijimamNabidku = true;
    setTimeout(() => { window._prijimamNabidku = false; }, 4000);

    // Zakázka už mohla být přidělena nebo dokončená – jinou nabídku už přijmout nelze
    const { data: stavPoptavky } = await window.sb.from("requests")
        .select("status").eq("id", requestId).maybeSingle();
    if (stavPoptavky && stavPoptavky.status !== "waiting") {
        window.showToast(
            stavPoptavky.status === "done" ? "Zakázka je dokončená" : "Zakázka je už přidělená",
            "Další nabídku k ní přijmout nelze.",
            "info"
        );
        window.closeOffersModal();
        return;
    }

    // Údaje o nabídce potřebujeme na víc míst – načteme je jednou dopředu
    const { data: nabidka } = await window.sb.from("offers")
        .select("message, craftsman_id, craftsman_name").eq("id", offerId).maybeSingle();

    const { error: chybaNabidky } = await window.sb.from("offers").update({status:"accepted"}).eq("id",offerId);
    if (chybaNabidky) {
        window.showToast("Nepodařilo se přijmout nabídku", chybaNabidky.message || "Zkus to prosím znovu.", "error");
        return;
    }

    // Podmínka .eq("status","waiting") je tu schválně: mezi kontrolou výše
    // a tímto zápisem může uběhnout vteřina, během které zákazník stihne
    // kliknout podruhé nebo přijmout jinou nabídku v druhé záložce.
    // Databáze tak přidělí zakázku jen jednou – druhý pokus nezmění nic.
    const { data: zmenene, error: chybaPoptavky } = await window.sb.from("requests")
        .update({status:"active",craftsman_name:craftsmanName,craftsman_id:(nabidka?.craftsman_id||null)})
        .eq("id",requestId).eq("status","waiting").select("id");

    if (!chybaPoptavky && (!zmenene || zmenene.length === 0)) {
        await window.sb.from("offers").update({status:"pending"}).eq("id",offerId);
        window.showToast("Zakázka už je přidělená", "Nabídku se nepodařilo přijmout, zkus stránku načíst znovu.", "info");
        window.closeOffersModal();
        if (window.loadCustomerRequestsFromDB) window.loadCustomerRequestsFromDB();
        return;
    }

    if (chybaPoptavky) {
        // Vrátíme nabídku zpět, ať nezůstane přijatá u poptávky, která je pořád volná
        await window.sb.from("offers").update({status:"pending"}).eq("id",offerId);
        window.showToast("Nepodařilo se přijmout nabídku", chybaPoptavky.message || "Zkus to prosím znovu.", "error");
        return;
    }

    // Ostatní nabídky u téhle poptávky už nemají smysl
    try {
        let { error: chybaUzavreni } = await window.sb.from("offers")
            .update({status:"rejected", duvod_odmitnuti:"jiny_remeslnik"})
            .eq("request_id", requestId).neq("id", offerId).eq("status", "pending");
        if (chybaUzavreni && /duvod_odmitnuti/.test(chybaUzavreni.message || "")) {
            // Databáze ještě nemá nový sloupec (nabidky_v1.sql): zavřeme je bez důvodu
            ({ error: chybaUzavreni } = await window.sb.from("offers").update({status:"rejected"})
                .eq("request_id", requestId).neq("id", offerId).eq("status", "pending"));
        }
        if (chybaUzavreni) console.error("Ostatní nabídky se nepodařilo uzavřít:", chybaUzavreni.message);
    } catch(e) { console.error("Ostatní nabídky se nepodařilo uzavřít:", e.message); }



    window.showToast("Nabídka přijata! ✅","Zahajuješ spolupráci s "+craftsmanName+".","success");
    const req=window.STATE.requests.find(r=>r.sbId===requestId);if(req){req.status="active";req.craftsman_name=craftsmanName;}
    if(window.refreshRequestsList)window.refreshRequestsList();if(window.refreshDashboard)window.refreshDashboard();
    window.activeChatId=String(requestId);
    window.goTab("messages","Zprávy");

    // Seznam konverzací musí doběhnout dřív, než konverzaci otevřeme
    if(window.loadCustomerConversations) await window.loadCustomerConversations();
    const idRemeslnika = nabidka?.craftsman_id || null;
    window.openConversation(requestId, craftsmanName, "craftsman"+requestId, idRemeslnika);
};

window.closeOffersModal = function() { const modal=document.getElementById("offers-modal"); if(modal){modal.classList.add("hidden");modal.classList.remove("opacity-100");} };

// Datum a čas v jednom – "2. 8. 2026, 14:32"
window.formatDatumCas = function(kdy) {
    if (!kdy) return "";
    const d = new Date(kdy);
    if (isNaN(d)) return "";
    return d.toLocaleDateString("cs", { day: "numeric", month: "numeric", year: "numeric" })
         + ", " + d.toLocaleTimeString("cs", { hour: "2-digit", minute: "2-digit" });
};

// Pořadí: aktivní nahoře, pak čekající, dokončené naposled – uvnitř vždy od nejnovější
window.seraditZakazky = function(zakazky) {
    const priorita = st => (st === "accepted" || st === "active") ? 0
                        : st === "rejected" ? 3
                        : (st === "done" || st === "completed") ? 2 : 1;
    return [...zakazky].sort((a, b) => {
        const rozdil = priorita(a.status) - priorita(b.status);
        if (rozdil !== 0) return rozdil;
        return new Date(b.vytvoreno || 0) - new Date(a.vytvoreno || 0);
    });
};

window.refreshCraftsmanJobs = function() {
    const completed=window.STATE.craftJobs.filter(j=>j.status==="done"||j.status==="completed").length;
    // Zrušené se nepočítají ani mezi aktivní, ani mezi dokončené
    const zrusene=window.STATE.craftJobs.filter(j=>j.status==="cancelled").length;
    // Odmítnuté nabídky nejsou aktivní práce
    const odmitnute=window.STATE.craftJobs.filter(j=>j.status==="rejected").length;
    const cnt=document.getElementById("jobs-active-count");if(cnt)cnt.innerText=window.STATE.craftJobs.length-completed-zrusene-odmitnute;
    const doneCnt=document.getElementById("jobs-done-count");if(doneCnt)doneCnt.innerText=completed;
    const list=document.getElementById("my-jobs-list");if(!list)return;
    list.querySelector(".text-center")?.remove();list.innerHTML="";
    window.seraditZakazky(window.STATE.craftJobs).forEach(job=>{
        const d=document.createElement("div"); d.className="bg-white dark:bg-[#0f172a] p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm fade-up";
        let badge='<span class="status-badge status-waiting">Čekám na odpověď</span>';
        if(job.status==="accepted"||job.status==="active")badge='<span class="status-badge status-active">Aktivní zakázka</span>';
        if(job.status==="done"||job.status==="completed")badge='<span class="status-badge status-done">Dokončeno</span>';
        if(job.status==="cancelled")badge='<span class="status-badge status-cancelled">Zrušeno zákazníkem</span>';
        if(job.status==="rejected")badge='<span class="status-badge bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-400">Odmítnuto</span>';

        // Odmítnutá nabídka: řemeslník má vidět, proč (a jestli může zkusit znovu)
        let odmitnutiHtml = "";
        if (job.status === "rejected") {
            const zbyva = window.MAX_POKUSU - (job.pokusy || 1);
            const mohuZnovu = job.stavZakazky === "waiting" && zbyva > 0;
            odmitnutiHtml = '<div class="mb-4 p-4 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-sm text-red-700 dark:text-red-400">'
                + '<p class="font-bold"><i class="fa-solid fa-circle-info mr-2"></i>Nabídka byla odmítnuta, z důvodu: ' + window.escapeHtml(window.textDuvoduProRemeslnika(job.duvod)) + '.</p>'
                + (mohuZnovu ? '<p class="mt-1.5 font-medium">Můžeš poslat novou nabídku, najdeš ji na Tržišti zakázek (zbývá pokusů: ' + zbyva + ').</p>' : '')
                + '</div>';
        }

        // Zrušení je konec zakázky – řemeslník má vědět proč, ne jen že
        let zruseniHtml = "";
        if (job.status === "cancelled") {
            zruseniHtml = '<div class="mb-4 p-4 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-sm text-red-700 dark:text-red-400">'
                + '<p class="font-bold"><i class="fa-solid fa-circle-info mr-2"></i>Zákazník zakázku zrušil</p>'
                + (job.zrusenoDuvod
                    ? '<p class="mt-1.5 font-medium">„' + window.escapeHtml(job.zrusenoDuvod) + '"</p>'
                    : '<p class="mt-1.5 font-medium opacity-70">Důvod neuvedl.</p>')
                + '</div>';
        }
        // Kontakty na zákazníka se odemknou, až je zakázka opravdu jeho
        const jeMoje = job.status==="accepted"||job.status==="active"||job.status==="done";
        let kontaktyHtml = "";
        if (jeMoje && job.popis) {
            // Nejdřív oddělíme data fotek, jinak by se vysypala mezi kontaktní údaje
            const rozdeleno = window.extractPhotoFromDesc(job.popis);
            const cistyPopis = rozdeleno.desc || "";
            const detaily = cistyPopis.includes("---")
                ? (cistyPopis.split("---")[1]||"").replace("📋 DOPLŇUJÍCÍ INFORMACE:","").trim()
                    .split(/\r?\n/).map(r=>r.trim()).filter(Boolean)
                : [];

            // Fotky závady patří řemeslníkovi, který zakázku dostal
            const fotkyZeStorage = (rozdeleno.soubory || []).map(c => window.fotkaMisto(c, window.FOTKA_TRIDY_NAHLED)).join("");
            const fotkyHtml = ((rozdeleno.photos || []).length || fotkyZeStorage)
                ? '<div class="flex flex-wrap gap-2 mt-3">'
                    + fotkyZeStorage
                    + (rozdeleno.photos || []).map(f =>
                        '<img src="data:' + f.mime + ';base64,' + f.photo + '" class="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700">'
                      ).join("")
                  + '</div>'
                : '';
            if (detaily.length || fotkyHtml) {
                kontaktyHtml = '<div class="mt-4 mb-4 p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700">'
                    + '<p class="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-2">Kontakt na zákazníka</p>'
                    + '<p class="text-sm font-bold dark:text-white mb-2">' + window.escapeHtml(job.zakaznik || 'Zákazník') + '</p>'
                    + (job.kontakt
                        ? '<div class="flex flex-wrap gap-2 mb-2">'
                          + (job.kontakt.ulice ? '<span class="text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">\uD83D\uDCCD ' + window.escapeHtml(job.kontakt.ulice) + (job.kontakt.mesto ? ', ' + window.escapeHtml(job.kontakt.mesto) : '') + '</span>' : '')
                          + (job.kontakt.telefon ? '<a href="tel:' + window.escapeHtml(String(job.kontakt.telefon).replace(/[^\d+]/g,'')) + '" class="text-xs font-bold text-remexo-600 dark:text-remexo-400 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-remexo-200 dark:border-remexo-500/30">\uD83D\uDCDE ' + window.escapeHtml(job.kontakt.telefon) + '</a>' : '')
                          + '</div>'
                        : '')
                    + (detaily.length ? '<div class="flex flex-wrap gap-2">'
                        + detaily.map(r=>'<span class="text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-100 dark:border-slate-700">'+window.escapeHtml(r)+'</span>').join("")
                        + '</div>' : '')
                    + fotkyHtml + '</div>';
            }
        }
        // Hotovo hlásí řemeslník, uzavírá to ale zákazník
        let dokonceniHtml = "";
        if (job.status === "accepted" || job.status === "active") {
            if (job.dokonceniNavrzeno) {
                const dnu = window.dnuOdOhlaseni(job.dokonceniNavrzeno);
                dokonceniHtml = '<div class="mb-4 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-500 dark:text-slate-400 text-center"><i class="fa-regular fa-hourglass-half mr-2"></i>Čeká na potvrzení zákazníkem'
                    + (dnu > 0 ? ' (' + dnu + (dnu === 1 ? ' den' : dnu < 5 ? ' dny' : ' dní') + ')' : '') + '</div>';
                // Když zákazník mlčí déle než týden, ať řemeslník nezůstane viset
                if (dnu >= 7) {
                    dokonceniHtml += '<button onclick="window.uzavritBezPotvrzeni(\'' + job.requestId + '\', this)" class="w-full mb-4 py-3 rounded-2xl border-2 border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold text-sm transition"><i class="fa-solid fa-lock mr-2"></i>Zákazník nereaguje – uzavřít zakázku</button>';
                }
            } else if (job.dokonceniOdZakaznika) {
                // Zákazník už práci označil za hotovou, čeká se na řemeslníka.
                // Bez tohohle by zakázka zůstala viset donekonečna.
                dokonceniHtml = '<div class="mb-3 p-3 rounded-2xl bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/20 text-sm font-bold text-green-700 dark:text-green-400">'
                    + '<i class="fa-solid fa-circle-check mr-1.5"></i>Zákazník označil práci za hotovou. Potvrď to a zakázka bude uzavřená.</div>'
                    + '<button onclick="window.potvrditDokonceniRemeslnikem(\'' + job.requestId + '\', this)" class="w-full mb-4 py-3 rounded-2xl bg-green-500 hover:bg-green-600 text-white font-bold transition">'
                    + '<i class="fa-solid fa-check mr-2"></i>Potvrdit dokončení</button>';
            } else {
                dokonceniHtml = '<button onclick="window.navrhnoutDokonceni(\'' + job.requestId + '\', this)" class="w-full mb-4 py-3 rounded-2xl border-2 border-green-500 text-green-600 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-500/10 font-bold text-sm transition"><i class="fa-solid fa-check mr-2"></i>Označit práci za hotovou</button>';
            }
            dokonceniHtml += '<button onclick="window.odstoupitZeZakazky(\'' + job.requestId + '\')" class="w-full mb-4 py-2.5 rounded-2xl text-slate-400 hover:text-red-500 font-bold text-xs transition"><i class="fa-solid fa-arrow-right-from-bracket mr-2"></i>Odstoupit ze zakázky</button>';
        }
        d.innerHTML='<div class="flex items-start justify-between mb-4"><div><h4 class="font-extrabold text-lg dark:text-white leading-tight">' + window.escapeHtml(job.title || 'Zakázka') + '</h4><p class="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1.5">' + job.time + '</p></div>' + badge + '</div>' + zruseniHtml + odmitnutiHtml + kontaktyHtml + dokonceniHtml + (job.status === "rejected" ? "" : '<button onclick="window.activeChatId=\'' + job.requestId + '\'; window.goTab(\'c-messages\',\'Zprávy\'); setTimeout(()=>window.openConversation(\'' + job.requestId + '\',\'Zákazník\',\'customer' + job.requestId + '\'),300);" class="text-sm font-bold text-remexo-500 hover:text-remexo-600 transition flex items-center gap-2"><i class="fa-regular fa-comment-dots"></i> Napsat zákazníkovi</button>');
        list.appendChild(d);
        // Bez tohohle zůstane u fotky jen prázdné místo - odkazy do Storage
        // se doplňují až po vykreslení, protože jsou asynchronní.
        window.doplnFotky(d);
    });
};

window.loadCraftsmanJobsFromDB = async function() {
    if(!window.sb||!window.APP_USER)return;

    // Skutečné hodnocení místo natvrdo napsané pětky
    if (window.nactiHodnoceni) {
        const { prumer, pocet } = await window.nactiHodnoceni(window.APP_USER.id);
        const el = document.getElementById("jobs-rating");
        if (el) el.innerText = pocet > 0 ? prumer.toFixed(1) + " ⭐" : "–";
        const popisek = document.getElementById("jobs-rating-label");
        if (popisek) popisek.innerText = pocet > 0
            ? (pocet === 1 ? "1 hodnocení" : pocet < 5 ? pocet + " hodnocení" : pocet + " hodnocení")
            : "Zatím bez hodnocení";
    }

    // Odmítnuté nabídky sem patří jen tehdy, když zákazník vybral důvod odmítnutí (filtr je níž).
    // Odstoupení od zakázky a stará odmítnutí bez důvodu tu zůstávají skrytá jako dosud.
    const { data: nabidky } = await window.sb.from("offers")
        .select("*, requests(title, category, status, description, customer_name, dokonceni_navrzeno, dokonceni_navrzeno_zakaznikem, craftsman_id, zruseno_kym, zruseno_duvod)")
        .eq("craftsman_id", window.APP_USER.id);

    // O tom, co je moje práce, rozhoduje stav POPTÁVKY, ne nabídky.
    // Nabídka zůstává "accepted", i když zákazník zakázku zrušil nebo
    // jsem z ní odstoupil – podle ní by karta zůstala viset navždy.
    // POZOR na pořadí: u zrušené zakázky zůstává craftsman_id vyplněné,
    // takže se na stav musíme ptát dřív než na to, komu je přidělená.
    const data = (nabidky || []).filter(o => {
        const p = o.requests;
        if (!p) return false;
        // Odmítnutá nabídka: ukážeme ji jen s důvodem, který zákazník vybral
        if (o.status === "rejected") return !!window.textDuvoduProRemeslnika(o.duvod_odmitnuti);
        // Zákazník zakázku zrušil – ukážeme ji, ale jen jako uzavřenou
        if (p.status === "cancelled") return true;
        // Poptávka je volná: buď čekám na rozhodnutí, nebo jsem odstoupil
        if (p.status === "waiting") return o.status === "pending";
        // Rozdělaná nebo hotová: patří tomu, komu je přidělená
        return p.craftsman_id === window.APP_USER.id;
    });

    if(data&&data.length>0){
        // Kontakt dostaneme z databáze jen u zakázek, které nám byly přiděleny
        const kontakty = {};
        try {
            const idcka = data.filter(o=>o.status==="accepted").map(o=>o.request_id);
            if (idcka.length) {
                const { data: kdata } = await window.sb.from("poptavka_kontakt")
                    .select("request_id, telefon, ulice, mesto").in("request_id", idcka);
                (kdata||[]).forEach(k => kontakty[String(k.request_id)] = k);
            }
        } catch(e) {}

        window.STATE.craftJobs=data.map(o=>{ let s=o.status;if(o.status!=="rejected"){if(o.requests?.status==="done")s="done";if(o.requests?.status==="cancelled")s="cancelled";} return {title:o.requests?.title||"Zakázka",requestId:o.request_id,status:s,duvod:o.duvod_odmitnuti||null,pokusy:o.pokusy||1,stavZakazky:o.requests?.status||null,popis:o.requests?.description||"",zakaznik:o.requests?.customer_name||"Zákazník",kontakt:kontakty[String(o.request_id)]||null,dokonceniNavrzeno:o.requests?.dokonceni_navrzeno||null,dokonceniOdZakaznika:o.requests?.dokonceni_navrzeno_zakaznikem||null,zrusenoKym:o.requests?.zruseno_kym||null,zrusenoDuvod:o.requests?.zruseno_duvod||null,vytvoreno:o.created_at,time:window.formatDatumCas(o.created_at)}; });
    } else {
        // Bez tohohle by po odstoupení z jediné zakázky zůstal na
        // obrazovce starý seznam, dokud uživatel nenačte stránku znovu
        window.STATE.craftJobs = [];
    }
    window.refreshCraftsmanJobs();
};

window.loadCustomerRequestsFromDB = async function() {
    if(!window.sb||!window.APP_USER)return;
    const {data}=await window.sb.from("requests").select("*").eq("customer_id",window.APP_USER.id).order("created_at",{ascending:false});
    if(data&&data.length>0){
        const idcka = data.map(r=>r.id);

        // Ke každé poptávce spočítáme čekající nabídky, ať je zákazník vidí bez klikání
        const pocty = {};
        try {
            const { data: nabidky } = await window.sb.from("offers")
                .select("request_id, status")
                .in("request_id", idcka);
            (nabidky||[]).forEach(o=>{
                // Zajímají nás jen nabídky, o kterých ještě zákazník nerozhodl
                if(o.status !== "pending") return;
                pocty[String(o.request_id)] = (pocty[String(o.request_id)]||0) + 1;
            });
        } catch(e) {}

        // Odstoupení řemeslníka – u poptávky nás zajímá vždy to poslední
        const odstoupeni = {};
        try {
            const { data: zaznamy } = await window.sb.from("odstoupeni")
                .select("request_id, craftsman_name, duvod, created_at")
                .in("request_id", idcka)
                .order("created_at",{ascending:false});
            (zaznamy||[]).forEach(z=>{
                const klic = String(z.request_id);
                if(!odstoupeni[klic]) odstoupeni[klic] = z;
            });
        } catch(e) {}

        window.STATE.requests=data.map(r=>({sbId:r.id,title:r.title,kat:r.category,popis:r.description,vytvoreno:r.created_at,time:window.formatDatumCas(r.created_at),status:r.status,craftsman_name:r.craftsman_name||null,dokonceniNavrzeno:r.dokonceni_navrzeno||null,zrusenoKym:r.zruseno_kym||null,zrusenoDuvod:r.zruseno_duvod||null,odstoupeni:odstoupeni[String(r.id)]||null,pocetNabidek:pocty[String(r.id)]||0}));
        if(window.refreshRequestsList)window.refreshRequestsList();if(window.refreshDashboard)window.refreshDashboard();
        if(window.aktualizujBublinuNabidek)window.aktualizujBublinuNabidek();
    }
};

window.loadMarketFromDB = async function() {
    const list=document.getElementById("market-list");if(!list||!window.sb)return;
    const {data,error}=await window.sb.from("requests").select("*").eq("status","waiting").order("created_at",{ascending:false});
    if(error||!data||data.length===0){list.innerHTML='<div class="text-center p-16 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-3xl"><i class="fa-solid fa-inbox text-5xl text-slate-300 dark:text-slate-600 mb-5 block"></i><p class="font-bold text-slate-500 text-lg">Zatím žádné poptávky ve tvém okolí.</p></div>';return;}
    window.STATE.marketRequests=data;
    if(window.nactiOblibene) await window.nactiOblibene();
    if(window.nactiMojeNabidky) await window.nactiMojeNabidky();
    list.innerHTML=(window.vyzvaKProfilu?window.vyzvaKProfilu():"")+(window.seradPoptavky?window.seradPoptavky(data):data).map((r,i)=>window.createBeautifulCard({id:r.id,sbId:r.id,created_at:r.created_at,title:r.title,kat:r.category||"Ostatní",popis:r.description||"",mesto:r.mesto||null,lat:r.lat,lon:r.lon,time:new Date(r.created_at).toLocaleDateString("cs"),status:r.status,urgency:r.urgency||"Střední",category:r.category,customer_name:r.customer_name||"Zákazník",price_estimate:r.price_estimate||"Dohodou"},true,i)).join("");
    window.doplnFotky(list);
};

window.toggleMarketView = async function(mode) {
    const listEl=document.getElementById("market-list"),mapEl=document.getElementById("market-map");
    const btnList=document.getElementById("toggle-list"),btnMap=document.getElementById("toggle-map");
    if(!listEl||!mapEl)return;
    if(mode==="map"){
        listEl.classList.add("hidden");mapEl.classList.remove("hidden");
        if(btnList)btnList.className=btnList.className.replace("bg-remexo-500 text-white","text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700");
        if(btnMap)btnMap.className=btnMap.className.replace("text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700","bg-remexo-500 text-white");
        if(window.loadMarketFromDB) await window.loadMarketFromDB();
        await window.initMarketMap();
    } else {
        mapEl.classList.add("hidden");listEl.classList.remove("hidden");
        if(btnMap)btnMap.className=btnMap.className.replace("bg-remexo-500 text-white","text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700");
        if(btnList)btnList.className=btnList.className.replace("text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700","bg-remexo-500 text-white");
    }
};

// Leaflet (mapa) se stahuje až ve chvíli, kdy uživatel mapu opravdu otevře.
// Dřív se načítal v hlavičce každému, včetně zákazníků, kteří mapu nikdy neuvidí.
window.nactiLeaflet = function() {
    if (window.L) return Promise.resolve();
    if (window._leafletPromise) return window._leafletPromise;

    window._leafletPromise = new Promise((hotovo, chyba) => {
        const css = document.createElement("link");
        css.rel = "stylesheet";
        css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
        document.head.appendChild(css);

        const js = document.createElement("script");
        js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
        js.onload = () => hotovo();
        js.onerror = () => { window._leafletPromise = null; chyba(new Error("Mapu se nepodařilo načíst")); };
        document.head.appendChild(js);
    });
    return window._leafletPromise;
};

window.initMarketMap = async function() {
    const mapEl=document.getElementById("market-map");if(!mapEl)return;
    try {
        await window.nactiLeaflet();
    } catch (e) {
        mapEl.innerHTML = '<div class="text-center text-slate-400 py-10 text-sm">Mapu se nepodařilo načíst. Zkus přepnout na seznam.</div>';
        return;
    }
    window._marketMarkers={};
    if(window._marketMap){window._marketMap.eachLayer(l=>{if(l instanceof L.Marker)window._marketMap.removeLayer(l);});}
    else{window._marketMap=L.map("market-map").setView([49.8,15.5],8);L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{attribution:"© OpenStreetMap",maxZoom:18}).addTo(window._marketMap);}
    const vsechny=window.STATE.marketRequests||[];
    // Mapa musí ukazovat totéž co seznam – tedy podle zvoleného filtru
    const filtr=window._aktivniFiltr||"all";
    const requests = filtr==="all" ? vsechny
        : filtr==="saved" ? vsechny.filter(r=>window.jeOblibena(r.id))
        : vsechny.filter(r=>window.kategorieSedi(r.category, filtr));
    const bounds=[];

    // Základna řemeslníka. Kulatý tmavý pin, aby se nepletl s kapkovitými
    // oranžovými piny zakázek. Vykresluje se i tehdy, když filtr nic nenajde -
    // "nikde nic, a tady jsem já" je platná informace.
    if (window.APP_POLOHA) {
        const domuIcon=L.divIcon({className:"",html:'<div style="background:#0f172a;color:#f59e0b;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(15,23,42,0.4);border:3px solid white;"><i class="fa-solid fa-house" style="font-size:13px;"></i></div>',iconSize:[34,34],iconAnchor:[17,17],popupAnchor:[0,-20]});
        const domuPopup=L.popup({maxWidth:240,minWidth:180}).setContent('<div class="remexo-pin-popup"><p class="title">Odsud vyjíždíte</p><p class="addr" style="margin-bottom:10px">Od tohoto místa počítáme vzdálenost k poptávkám. Změnit ho můžeš v profilu.</p></div>');
        L.marker([window.APP_POLOHA.lat,window.APP_POLOHA.lon],{icon:domuIcon,zIndexOffset:1000}).addTo(window._marketMap).bindPopup(domuPopup);
        bounds.push([window.APP_POLOHA.lat,window.APP_POLOHA.lon]);
    }

    if(requests.length===0){
        if(bounds.length>0)window._marketMap.setView(bounds[0],12);
        setTimeout(()=>window._marketMap&&window._marketMap.invalidateSize(),100);
        return;
    }
    const pinIcon=L.divIcon({className:"",html:'<div style="background:#f59e0b;color:white;width:36px;height:36px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(245,158,11,0.45);border:2px solid white;"><i class="fa-solid fa-hammer" style="transform:rotate(45deg);font-size:13px;"></i></div>',iconSize:[36,36],iconAnchor:[18,36],popupAnchor:[0,-38]});
    for(let i=0;i<requests.length;i++){
        const r=requests[i];
        // Umísťujeme podle města, ne podle přesné adresy – ta je chráněná
        // a pin u konkrétního domu by ji prozradil stejně dobře jako text.
        const mestoMatch=(r.description||"").match(/📍\s*([^\n]+)/);
        const displayCity=(r.mesto||"").trim() || (mestoMatch?mestoMatch[1].trim():"Olomouc");
        try{
            // Souřadnice máme uložené už od zadání poptávky, zaokrouhlené
            // na ~100 m. Adresu tedy nemusíme nikam posílat a mapa je rychlejší.
            let lat=null, lon=null;
            if(r.lat!=null && r.lon!=null){
                lat=parseFloat(r.lat); lon=parseFloat(r.lon);
            } else {
                // Starší poptávky souřadnice nemají – umístíme je podle města
                const resp=await fetch("https://nominatim.openstreetmap.org/search?format=json&q="+encodeURIComponent(displayCity+", Česká republika")+"&limit=1",{headers:{"Accept-Language":"cs"}});
                const geo=await resp.json();
                if(geo&&geo.length>0){ lat=parseFloat(geo[0].lat); lon=parseFloat(geo[0].lon); }
            }
            if(lat!=null && lon!=null && !isNaN(lat) && !isNaN(lon)){
                bounds.push([lat,lon]);
                const urgencyColor=r.urgency==="Vysoká"?"#ef4444":r.urgency==="Nízká"?"#22c55e":"#f59e0b";
                const popup=L.popup({maxWidth:280,minWidth:220}).setContent('<div class="remexo-pin-popup"><span class="cat-badge">'+window.escapeHtml(r.category||"Ostatní")+'</span><p class="title">'+window.escapeHtml(r.title||"Poptávka")+'</p><p class="addr"><i class="fa-solid fa-location-dot" style="color:#f59e0b;margin-right:4px"></i>'+window.escapeHtml(displayCity)+(function(){var t=window.formatVzdalenost&&window.formatVzdalenost(window.vzdalenostPoptavky({lat:lat,lon:lon}));return t?' &middot; '+window.escapeHtml(t)+' od tebe':'';})()+'</p><div style="display:flex;gap:8px;margin-bottom:10px"><span style="font-size:11px;font-weight:700;color:'+urgencyColor+';background:'+urgencyColor+'18;padding:3px 8px;border-radius:6px;">'+window.escapeHtml(r.urgency||"Střední")+' priorita</span>'+(r.price_estimate?'<span style="font-size:11px;font-weight:700;color:#0f172a;background:#f1f5f9;padding:3px 8px;border-radius:6px;">'+window.escapeHtml(r.price_estimate)+'</span>':'')+'</div><button class="offer-btn" onclick="window.openOfferModal(\''+r.id+'\'); document.querySelectorAll(\'.leaflet-popup-close-button\').forEach(b=>b.click());">Poslat nabídku →</button><button onclick="window.showRequestDetail(\''+r.id+'\')" style="width:100%;margin-top:6px;padding:8px;border:1px solid #e2e8f0;background:#fff;color:#475569;border-radius:8px;font-weight:700;font-size:12px;cursor:pointer;">Zobrazit detail poptávky</button></div>');
                const marker=L.marker([lat,lon],{icon:pinIcon}).addTo(window._marketMap).bindPopup(popup);
                window._marketMarkers[r.id]=marker;
            }
        }catch(e){}
    }
    if(bounds.length>0)window._marketMap.fitBounds(bounds,{padding:[40,40],maxZoom:13});
    setTimeout(()=>window._marketMap&&window._marketMap.invalidateSize(),100);
};

// Ze seznamu na mapu – přepne pohled a otevře bublinu u konkrétní poptávky
window.showOnMap = async function(id) {
    const req = window.najdiPoptavku(id);
    if(!req) return;

    window.showToast("Hledám na mapě…", (req.title||"Poptávka"), "info");
    await window.toggleMarketView("map");

    const marker = window._marketMarkers && window._marketMarkers[id];
    if(!marker){
        window.showToast("Adresu nelze zobrazit","U této poptávky se nepodařilo najít přesné místo na mapě.","error");
        return;
    }

    window._marketMap.setView(marker.getLatLng(), 15, { animate: true });
    marker.openPopup();
};

// Z mapy zpět do seznamu – najde kartu poptávky a zvýrazní ji
window.showRequestDetail = async function(id) {
    document.querySelectorAll(".leaflet-popup-close-button").forEach(b=>b.click());
    await window.toggleMarketView("list");

    const filterAll = document.getElementById("filter-all");
    if(filterAll) window.filterMarket("all", filterAll);

    setTimeout(()=>{
        const karta = document.getElementById("market-card-"+id);
        if(!karta) return;
        karta.scrollIntoView({ behavior:"smooth", block:"center" });
        karta.style.transition = "box-shadow .3s, border-color .3s";
        karta.style.borderColor = "#f59e0b";
        karta.style.boxShadow = "0 0 0 4px rgba(245,158,11,0.25)";
        setTimeout(()=>{ karta.style.borderColor=""; karta.style.boxShadow=""; }, 2500);
    }, 150);
};

// Kategorie píše AI sama, takže se liší velikost písmen i tvar slova
// ("instalatérství" vs "Instalatér"). Proto porovnáváme volněji.
window.normalizovatKategorii = function(s) {
    return (s || '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().trim();
};

// Kategorie, na které máme vlastní tlačítko
window.ZNAME_KATEGORIE = ["Instalatérství", "Elektrikář", "Malíř", "Tesař", "Zámečník"];

window.kategorieSedi = function(kategoriePoptavky, filtr) {
    // "Ostatní" = vše, co nespadá pod žádné z ostatních tlačítek
    // (sem patří i starší poptávky s kategoriemi jako "Truhlářství")
    if (window.normalizovatKategorii(filtr) === "ostatni") {
        return !window.ZNAME_KATEGORIE.some(k => window.kategorieSedi(kategoriePoptavky, k));
    }
    const a = window.normalizovatKategorii(kategoriePoptavky);
    const b = window.normalizovatKategorii(filtr);
    if (!a || !b) return false;
    return a === b || a.startsWith(b) || b.startsWith(a);
};

// === MOJE NABÍDKY ===
// Na jednu poptávku smí řemeslník reagovat jen jednou.
// Po odmítnutí ale může zkusit štěstí znovu s novou nabídkou.
// Kolikrát smí řemeslník na jednu poptávku reagovat (původní nabídka + opravné pokusy)
window.MAX_POKUSU = 2;

window._mojeNabidky = new Map(); // id poptávky -> { stav, pokusy }

window.nactiMojeNabidky = async function() {
    window._mojeNabidky = new Map();
    if (!window.sb || !window.APP_USER) return;
    try {
        let { data, error } = await window.sb
            .from("offers")
            .select("request_id, status, pokusy, duvod_odmitnuti, requests(status)")
            .eq("craftsman_id", window.APP_USER.id);
        if (error && /duvod_odmitnuti/.test(error.message || "")) {
            // Databáze ještě nemá nový sloupec (nabidky_v1.sql)
            ({ data, error } = await window.sb
                .from("offers")
                .select("request_id, status, pokusy, requests(status)")
                .eq("craftsman_id", window.APP_USER.id));
        }
        if (error) throw error;
        (data || []).forEach(o => window._mojeNabidky.set(String(o.request_id), {
            stav: o.status,
            stavZakazky: o.requests?.status || null,
            pokusy: o.pokusy || 1,
            duvod: o.duvod_odmitnuti || null
        }));
    } catch (e) {
        console.error("Nepodařilo se načíst odeslané nabídky:", e.message);
    }
};

window.stavMeNabidky = function(id) {
    const zaznam = window._mojeNabidky.get(String(id));
    return zaznam ? zaznam.stav : null;
};

// Důvod odmítnutí mojí nabídky (text pro řemeslníka), nebo "" když ho zákazník nevybral
window.duvodOdmitnutiMojeNabidky = function(id) {
    const zaznam = window._mojeNabidky.get(String(id));
    return zaznam && zaznam.duvod ? window.textDuvoduProRemeslnika(zaznam.duvod) : "";
};

window.pocetPokusu = function(id) {
    const zaznam = window._mojeNabidky.get(String(id));
    return zaznam ? (zaznam.pokusy || 1) : 0;
};

// Vyčerpal už všechny pokusy?
window.dosleMiPokusy = function(id) {
    return window.pocetPokusu(id) >= window.MAX_POKUSU;
};

// Blokujeme čekající, přijaté a ty, kde už řemeslník vyčerpal pokusy
window.uzJsemNabidl = function(id) {
    const stav = window.stavMeNabidky(id);
    if (stav === "pending" || stav === "accepted") return true;
    if (stav === "rejected" && window.dosleMiPokusy(id)) return true;
    return false;
};

// === OBLÍBENÉ POPTÁVKY ===
// Uloženo v databázi (tabulka "oblibene"), takže je řemeslník vidí i na jiném zařízení
window._oblibene = new Set();

window.nactiOblibene = async function() {
    window._oblibene = new Set();
    if (!window.sb || !window.APP_USER) return;
    try {
        const { data, error } = await window.sb
            .from("oblibene")
            .select("request_id")
            .eq("user_id", window.APP_USER.id);
        if (error) throw error;
        (data || []).forEach(r => window._oblibene.add(String(r.request_id)));
    } catch (e) {
        console.error("Nepodařilo se načíst oblíbené:", e.message);
    }
};

window.jeOblibena = function(id) {
    return window._oblibene.has(String(id));
};

// Přepne vzhled tlačítka (používáme i pro vrácení stavu, když zápis selže)
window._vykresliZalozku = function(btnEl, jeOblibena) {
    if (!btnEl) return;
    const ikona = btnEl.querySelector("i");
    if (ikona) ikona.className = jeOblibena ? "fa-solid fa-bookmark" : "fa-regular fa-bookmark";
    btnEl.classList.toggle("text-remexo-500", jeOblibena);
    btnEl.classList.toggle("border-remexo-500", jeOblibena);
    btnEl.classList.toggle("text-slate-400", !jeOblibena);
};

window.toggleOblibene = async function(id, btnEl) {
    if (!window.sb || !window.APP_USER) {
        window.showToast("Nejsi přihlášen", "Pro ukládání poptávek se přihlas.", "error");
        return;
    }

    const bylaOblibena = window.jeOblibena(id);
    const klic = String(id);

    // Nejdřív překlopíme vzhled, ať to reaguje okamžitě
    if (bylaOblibena) window._oblibene.delete(klic); else window._oblibene.add(klic);
    window._vykresliZalozku(btnEl, !bylaOblibena);

    try {
        let error;
        if (bylaOblibena) {
            ({ error } = await window.sb.from("oblibene").delete()
                .eq("user_id", window.APP_USER.id).eq("request_id", id));
        } else {
            ({ error } = await window.sb.from("oblibene")
                .insert({ user_id: window.APP_USER.id, request_id: id }));
        }
        if (error) throw error;

        const req = window.najdiPoptavku ? window.najdiPoptavku(id) : null;
        window.showToast(
            bylaOblibena ? "Odebráno z uložených" : "Uloženo ⭐",
            req?.title || "Poptávka",
            bylaOblibena ? "info" : "success"
        );

        // Když si prohlíží uložené a jednu odebere, ať karta rovnou zmizí
        if (window._aktivniFiltr === "saved") {
            const tlacitko = document.getElementById("filter-saved");
            window.filterMarket("saved", tlacitko);
        }
    } catch (e) {
        // Zápis selhal – vrátíme stav zpět, ať uživatel nevidí něco jiného, než je uloženo
        if (bylaOblibena) window._oblibene.add(klic); else window._oblibene.delete(klic);
        window._vykresliZalozku(btnEl, bylaOblibena);
        window.showToast("Nepodařilo se uložit", e.message || "Zkus to prosím znovu.", "error");
    }
};

window.filterMarket = function(kat, triggerEl) {
    const activeBtn = triggerEl || document.activeElement;
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.classList.remove('bg-remexo-500','text-white','shadow-md');
        btn.classList.add('bg-white','dark:bg-slate-800','border','border-slate-200','dark:border-slate-700','text-slate-600','dark:text-slate-300');
    });
    if (activeBtn && activeBtn.classList && activeBtn.classList.contains('filter-btn')) {
        activeBtn.classList.add('bg-remexo-500','text-white','shadow-md');
        activeBtn.classList.remove('bg-white','dark:bg-slate-800','border','border-slate-200','dark:border-slate-700','text-slate-600','dark:text-slate-300');
    }
    window._aktivniFiltr = kat;
    // Když je zrovna otevřená mapa, překreslíme i ji
    const mapEl = document.getElementById("market-map");
    if (mapEl && !mapEl.classList.contains("hidden") && window.initMarketMap) {
        setTimeout(()=>window.initMarketMap(), 50);
    }
    const data = Array.isArray(window.STATE?.marketRequests) ? window.STATE.marketRequests : [];
    let filtered;
    if (kat === 'all') filtered = data;
    else if (kat === 'saved') filtered = data.filter(r => window.jeOblibena(r.id));
    else filtered = data.filter(r => window.kategorieSedi(r.category, kat));

    const list = document.getElementById('market-list');
    if (!list) return;
    if (!filtered.length) {
        if (kat === 'all') {
            // Úplně prázdné tržiště: řemeslník nesmí odejít s pocitem, že appka nefunguje
            const chybiProfil = window.chybejiciUdajeProfilu ? window.chybejiciUdajeProfilu().length > 0 : false;
            list.innerHTML = '<div class="text-center bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-3xl py-12 px-6">'
                + '<i class="fa-solid fa-hourglass-half text-4xl text-remexo-500 mb-4 block"></i>'
                + '<p class="font-extrabold text-lg dark:text-white mb-2">Zatím tu nejsou žádné poptávky</p>'
                + '<p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">Remexo v Olomouci právě začíná. Jakmile zákazník zadá poptávku, pošleme ti e-mail. '
                + 'Mezitím si doplň profil a IČO, ať můžeš poslat nabídku hned, jak nějaká přijde.</p>'
                + '<button onclick="window.goTab(\'profile\',\'Můj profil\')" class="mt-5 bg-remexo-500 hover:bg-remexo-600 text-white font-bold px-6 py-3 rounded-xl text-sm transition">'
                + (chybiProfil ? 'Doplnit profil' : 'Zkontrolovat profil a IČO') + '</button></div>';
            window.aktualizujCtaTrziste(0);
            return;
        }
        const hlaska = kat === 'saved'
            ? 'Zatím nemáš uložené žádné poptávky. Ukládej je záložkou na kartě.'
            : 'Žádné poptávky v této kategorii.';
        list.innerHTML = '<div class="text-center text-slate-400 py-10">' + hlaska + '</div>';
        window.aktualizujCtaTrziste(0);
        return;
    }
    list.innerHTML = (window.vyzvaKProfilu?window.vyzvaKProfilu():"") + (window.seradPoptavky?window.seradPoptavky(filtered):filtered).map((req, i) => window.createBeautifulCard(req, true, i)).join('');
    window.doplnFotky(list);
    window.aktualizujCtaTrziste(filtered.length);
};

// Text v hlavní akci na tržišti - skutečný počet, žádný placeholder
window.aktualizujCtaTrziste = function(pocet) {
    const el = document.getElementById('market-cta-count');
    if (!el) return;
    if (!Number.isFinite(pocet) || pocet <= 0) { el.innerText = 'Zobrazit poptávky'; return; }
    const slovo = pocet === 1 ? 'nová poptávka' : (pocet < 5 ? 'nové poptávky' : 'nových poptávek');
    el.innerText = pocet + ' ' + slovo;
};

// ---- BOŘEK JAKO PORADCE NA NÁSTĚNCE ----
// Naviguje uživatele, který neví, co má dělat. Nediagnostikuje závady
// a netvrdí, že fungují věci, které zatím nemáme spuštěné.
// Systémové prompty jsou nově na serveru v api/borek-ai.js.
// Klient posílá jen název režimu ('poptavka' / 'poradce').

window.otevriBorka = function() {
    window.openModal('borek-modal');
    // Na mobilu klávesnice zabírá půl obrazovky, tak nefokusujeme automaticky
    if (window.innerWidth >= 1024) {
        setTimeout(() => { const i = document.getElementById('borek-otazka'); if (i) i.focus(); }, 320);
    }
};

window.zavriBorka = function() {
    window.closeModal('borek-modal');
};

window.zeptejSeBorka = async function(prednastavenyDotaz) {
    const vstup = document.getElementById('borek-otazka');
    const vystup = document.getElementById('borek-odpoved');
    const uvod = document.getElementById('borek-uvod');
    if (!vystup) return;

    const dotaz = (prednastavenyDotaz || (vstup ? vstup.value : '') || '').trim();
    if (!dotaz) { if (vstup) vstup.focus(); return; }
    if (dotaz.length > 500) {
        window.borekVypis('Zkus dotaz napsat kratší, ať se v tom vyznám.');
        return;
    }
    if (window._borekPracuje) return;
    window._borekPracuje = true;

    if (uvod) uvod.classList.add('hidden');
    vystup.classList.remove('hidden');

    // Otázka uživatele
    const blokOtazky = document.createElement('div');
    blokOtazky.className = 'flex justify-end mb-3';
    const bublina = document.createElement('div');
    bublina.className = 'bg-remexo-500 text-white rounded-2xl rounded-tr-md px-4 py-2.5 text-sm max-w-[85%]';
    bublina.innerText = dotaz;
    blokOtazky.appendChild(bublina);
    vystup.appendChild(blokOtazky);

    // Načítání
    const cekani = document.createElement('div');
    cekani.className = 'flex items-center gap-2 text-slate-400 text-sm mb-3';
    cekani.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Bořek přemýšlí...';
    vystup.appendChild(cekani);
    window.borekScroll();

    if (vstup && !prednastavenyDotaz) vstup.value = '';

    try {
        const text = await window.callGeminiAPI([{ text: dotaz }], 'poradce', false);
        const cisty = String(text || '').trim();
        if (!cisty) throw new Error('prázdná odpověď');
        cekani.remove();
        window.borekVypis(cisty);
    } catch (e) {
        cekani.remove();
        window.borekVypis(
            e && e.pretizeno
                ? 'Bořek je zrovna zavalený, moc lidí se ptá naráz. Zkus to prosím za minutu.'
                : (e && e.message && e.message.indexOf('hodně lidem') > -1)
                    ? e.message
                    : 'Bořkovi se teď nedaří odpovědět. Zkus to prosím za chvíli, nebo rovnou zadej poptávku a on ti s ní pomůže.'
        );
    } finally {
        window._borekPracuje = false;
    }
};

// Vypíše Bořkovu odpověď. Vždy jako text, nikdy jako HTML.
window.borekVypis = function(text) {
    const vystup = document.getElementById('borek-odpoved');
    if (!vystup) return;
    vystup.classList.remove('hidden');
    const radek = document.createElement('div');
    radek.className = 'flex gap-2 mb-4';
    const ikona = document.createElement('img');
    ikona.src = '/borek-hlava.PNG'; ikona.alt = '';
    ikona.className = 'w-7 h-7 object-contain shrink-0 mt-0.5';
    const bublina = document.createElement('div');
    bublina.className = 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-2xl rounded-tl-md px-4 py-2.5 text-sm leading-relaxed max-w-[85%]';
    bublina.innerText = text;
    radek.appendChild(ikona); radek.appendChild(bublina);
    vystup.appendChild(radek);
    window.borekScroll();
};

window.borekScroll = function() {
    const telo = document.getElementById('borek-telo');
    if (telo) telo.scrollTop = telo.scrollHeight;
};

window.openPublicProfile = async function(userId) {
    if (!userId || !window.sb) return;
    const modal = document.getElementById("public-profile-modal");
    
    document.getElementById("pp-name").innerText = "Načítám...";
    document.getElementById("pp-bio").innerText = "Zjišťuji informace...";
    document.getElementById("pp-city").innerHTML = "";
    document.getElementById("pp-avatar").src = "https://api.dicebear.com/7.x/avataaars/svg?seed=loading";
    
    modal.classList.remove("hidden"); void modal.offsetWidth; modal.classList.add("opacity-100");

    try {
        const { data, error } = await window.sb.from('public_profiles').select('*').eq('id', userId).single();
        if (data) {
            document.getElementById("pp-name").innerText = data.full_name || "Uživatel";
            document.getElementById("pp-role").innerText = data.role === "customer" ? "Zákazník" : "Řemeslník";

            // Odznak ověření. Zákazník se podle profilu rozhoduje,
            // takže tady dává větší smysl než kdekoliv jinde.
            const odz = document.getElementById("pp-overeni");
            if (odz) {
                if (data.role !== "customer" && data.overeno) {
                    odz.className = "inline-flex items-center gap-1 px-3 py-1 bg-green-100 dark:bg-green-500/15 text-green-700 dark:text-green-400 text-xs font-black uppercase tracking-wider rounded-lg";
                    odz.innerHTML = '<i class="fa-solid fa-circle-check"></i> Ověřen';
                    odz.title = "Živnostenské oprávnění zkontrolováno v rejstříku";
                } else {
                    odz.className = "hidden";
                    odz.innerHTML = "";
                }
            }
            document.getElementById("pp-city").innerHTML = data.city ? `<i class="fa-solid fa-location-dot mr-1"></i> ${window.escapeHtml(data.city)}` : "";
            // Skutečný průměr z hodnocení, ne natvrdo napsaná pětka
            const ratingEl = document.getElementById("pp-rating");
            if (ratingEl) {
                ratingEl.innerText = "–";
                if (window.nactiHodnoceni) {
                    const { prumer, pocet } = await window.nactiHodnoceni(userId);
                    ratingEl.innerText = pocet > 0 ? prumer.toFixed(1) : "–";
                }
            }
            document.getElementById("pp-bio").innerText = data.bio || "Tento uživatel zatím nevyplnil žádný popis.";
            // avatar_url si uživatel ukládá sám, proto pustíme jen https odkaz
            const nahradniAvatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(data.full_name || "uzivatel")}&backgroundColor=0f172a`;
            const avatar = (typeof data.avatar_url === "string" && /^https:\/\//i.test(data.avatar_url))
                ? data.avatar_url : nahradniAvatar;
            document.getElementById("pp-avatar").src = avatar;
        } else {
            document.getElementById("pp-name").innerText = "Profil nenalezen";
            document.getElementById("pp-bio").innerText = "Tento uživatel si ještě neuložil veřejný profil (Musí kliknout na 'Uložit změny v profilu').";
        }
    } catch (e) { document.getElementById("pp-name").innerText = "Chyba načítání"; }
};

window.closePublicProfile = function() {
    const modal = document.getElementById("public-profile-modal");
    if (modal) { modal.classList.remove("opacity-100"); setTimeout(() => modal.classList.add("hidden"), 300); }
};
// === PŘEDVYPLNĚNÍ POPTÁVKY Z LANDING PAGE ===
// Tuto funkci přidej na KONEC souboru js/features.js (nebo kamkoliv do něj)
window.applyPendingPoptavka = function() {
    const data = window.PENDING_POPTAVKA;
    if (!data) return;

    // Profil ještě není vyplněný – poptávku si podržíme a doplníme ji,
    // jakmile profil uloží (jinak by o ni přišel)
    const chybi = window.chybejiciUdajeProfilu ? window.chybejiciUdajeProfilu() : [];
    if (chybi.length > 0) {
        window.showToast("Nejprve vyplň profil", "Tvou poptávku máme uloženou. Doplň: " + chybi.join(", ") + ".", "info");
        window.goTab("profile", "Můj profil");
        return;
    }

    window.PENDING_POPTAVKA = null;
    try { localStorage.removeItem("remexo_pending_poptavka"); } catch(e){}

    window.goTab("new", "Nová poptávka");

    setTimeout(() => {
        const setText = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val || ""; };
        setText("r-nazev", data.title);
        setText("r-kat", data.kategorie);
        setText("r-nal", data.nalehavost);
        setText("r-cena", data.cena);
        setText("r-popis", data.popis);

        const formEl = document.getElementById("popt-form");
        const resultEl = document.getElementById("popt-result");
        if (formEl) formEl.classList.add("hidden");
        if (resultEl) resultEl.classList.remove("hidden");

        if (window.showToast) {
            window.showToast("Poptávka načtena! 📋", "Zkontroluj údaje a pokračuj k adrese.", "success");
        }
    }, 300);
};

// ============================================================
// ÚVODNÍ NÁVOD PRO NOVÉ UŽIVATELE
// Při prvním přihlášení se ukáže krátký návod o třech krocích podle role.
// Že už ho uživatel viděl, se pamatuje v účtu (user_metadata) i v tomto prohlížeči.
// Znovu ho jde otevřít z konzole: otevritUvod("customer") nebo otevritUvod("craftsman").
// ============================================================
(function () {
    const KROKY = {
        customer: [
            { ikona: "📸", nadpis: "Zadej poptávku", text: "Klikni na „Vytvořit poptávku“, popiš, co je potřeba opravit, a přidej fotku. Bořek (AI asistent) z toho připraví zadání pro řemeslníky." },
            { ikona: "📩", nadpis: "Vyber nabídku", text: "Řemeslníci ti pošlou nabídky a my ti dáme vědět e-mailem. Porovnáš je a tu, která ti sedí, přijmeš." },
            { ikona: "💬", nadpis: "Domluv se v chatu", text: "S vybraným řemeslníkem si napíšeš přímo v aplikaci v části Zprávy a domluvíte termín i detaily. Platby přes aplikaci zatím připravujeme." }
        ],
        craftsman: [
            { ikona: "🧰", nadpis: "Doplň si profil", text: "V části Profil vyplň město, telefon a IČO. Podle města ti Tržiště zakázek ukáže, které poptávky jsou nejblíž." },
            { ikona: "🔎", nadpis: "Vyber zakázku", text: "Na Tržišti zakázek otevři detail poptávky a pošli nabídku s cenou a krátkou zprávou. Když zákazník nabídku odmítne, můžeš to zkusit ještě jednou." },
            { ikona: "🤝", nadpis: "Domluv se se zákazníkem", text: "Když zákazník nabídku přijme, najdeš zakázku v Moje práce a můžeš si s ním psát. O nových poptávkách ti dáme vědět e-mailem." }
        ]
    };
    const POZNAMKA = "Když si nebudeš vědět rady, napiš nám přes tlačítko „Nahlásit problém“.";

    const druh = (role) => (role === "customer" ? "customer" : "craftsman");
    const klic = (role) => "remexo_uvod_" + ((window.APP_USER && window.APP_USER.id) || "") + "_" + druh(role);

    function uzVidel(role) {
        try {
            const m = window.APP_USER && window.APP_USER.user_metadata;
            if (m && m["uvod_" + druh(role)]) return true;
        } catch (e) {}
        try { return localStorage.getItem(klic(role)) === "1"; } catch (e) { return false; }
    }

    function oznacVidel(role) {
        try { localStorage.setItem(klic(role), "1"); } catch (e) {}
        try {
            const data = {}; data["uvod_" + druh(role)] = true;
            if (window.APP_USER) window.APP_USER.user_metadata = Object.assign({}, window.APP_USER.user_metadata, data);
            if (window.sb) {
                const p = window.sb.auth.updateUser({ data: data });
                if (p && p.catch) p.catch(function () {});
            }
        } catch (e) {}
    }

    window.otevritUvod = function (role, nahled) {
        if (document.getElementById("uvod-modal")) return;
        const kroky = KROKY[druh(role)];
        let i = 0;

        const el = document.createElement("div");
        el.id = "uvod-modal";
        el.setAttribute("role", "dialog");
        el.setAttribute("aria-modal", "true");
        el.setAttribute("aria-labelledby", "uvod-nadpis");
        el.style.cssText = "position:fixed;inset:0;z-index:650;display:flex;align-items:center;justify-content:center;padding:1rem;"
            + "background:rgba(15,23,42,.6);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);opacity:0;transition:opacity .3s ease;";
        el.innerHTML =
            '<div class="bg-white dark:bg-[#0f172a] rounded-[2rem] shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-md p-8" style="max-height:92vh;overflow-y:auto;">'
          +   '<div id="uvod-ikona" style="width:64px;height:64px;border-radius:1rem;background:rgba(245,158,11,.12);display:flex;align-items:center;justify-content:center;font-size:2rem;margin-bottom:1.25rem;"></div>'
          +   '<h3 id="uvod-nadpis" class="text-2xl font-black mb-2 dark:text-white"></h3>'
          +   '<p id="uvod-text" class="text-slate-500 dark:text-slate-400 text-sm" style="line-height:1.6;min-height:5.5rem;"></p>'
          +   '<p id="uvod-poznamka" class="text-slate-400 text-xs" style="line-height:1.5;margin-top:.75rem;"></p>'
          +   '<div id="uvod-tecky" style="display:flex;justify-content:center;margin:1.25rem 0;"></div>'
          +   '<button type="button" id="uvod-dal" class="w-full bg-remexo-500 hover:bg-remexo-600 text-white py-3.5 rounded-xl font-bold transition shadow-md"></button>'
          +   '<button type="button" id="uvod-preskocit" class="text-slate-500 hover:text-remexo-500 text-sm font-bold transition" style="display:block;width:100%;margin-top:.5rem;padding:.5rem;">Přeskočit</button>'
          + '</div>';

        const q = (id) => el.querySelector("#" + id);

        function zavrit() {
            document.removeEventListener("keydown", klavesa);
            el.style.opacity = "0";
            setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 300);
            if (!nahled) oznacVidel(role);
        }
        function klavesa(e) { if (e.key === "Escape") zavrit(); }

        function kresli() {
            const k = kroky[i], posledni = i === kroky.length - 1;
            q("uvod-ikona").textContent = k.ikona;
            q("uvod-nadpis").textContent = (i + 1) + ". " + k.nadpis;
            q("uvod-text").textContent = k.text;
            q("uvod-poznamka").textContent = posledni ? POZNAMKA : "";
            q("uvod-dal").textContent = posledni ? "Rozumím, jdu na to" : "Další";
            q("uvod-preskocit").style.display = posledni ? "none" : "block";
            q("uvod-tecky").innerHTML = kroky.map(function (_, n) {
                return '<span style="width:' + (n === i ? "22px" : "8px") + ';height:8px;border-radius:9999px;margin:0 3px;transition:all .25s ease;background:'
                    + (n === i ? "#f59e0b" : "rgba(148,163,184,.45)") + ';"></span>';
            }).join("");
        }

        q("uvod-dal").addEventListener("click", function () {
            if (i < kroky.length - 1) { i++; kresli(); } else { zavrit(); }
        });
        q("uvod-preskocit").addEventListener("click", zavrit);
        document.addEventListener("keydown", klavesa);

        kresli();
        document.body.appendChild(el);
        void el.offsetWidth;
        el.style.opacity = "1";
        q("uvod-dal").focus();
    };

    // Sám se ukáže jen při prvním přihlášení dané role
    window.spustUvodPokudJeTreba = function (role) {
        try {
            if (!window.APP_USER || uzVidel(role)) return;
            const heslo = document.getElementById("new-pw-modal");
            if (heslo && !heslo.classList.contains("hidden")) return; // právě se mění heslo
            const app = document.getElementById("main-app");
            if (!app || app.classList.contains("hidden")) return;
            window.otevritUvod(role);
        } catch (e) {}
    };

    // initApp je v app.js (načítá se až po tomhle souboru), proto se zavěsíme po načtení stránky
    window.addEventListener("load", function () {
        const puvodni = window.initApp;
        if (typeof puvodni !== "function" || puvodni.__uvod) return;
        window.initApp = function (role) {
            const vysledek = puvodni.apply(this, arguments);
            setTimeout(function () { window.spustUvodPokudJeTreba(role); }, 1500);
            return vysledek;
        };
        window.initApp.__uvod = true;
    });
})();
