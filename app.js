// === PŘÍJEM POPTÁVKY Z LANDING PAGE ===
(function() {
    const params = new URLSearchParams(window.location.search);
    const p = params.get('poptavka');
    const KLIC = 'remexo_pending_poptavka';
    const PLATNOST_MS = 2 * 60 * 60 * 1000; // 2 hodiny
    if (p) {
        try {
            const json = decodeURIComponent(escape(atob(decodeURIComponent(p))));
            window.PENDING_POPTAVKA = JSON.parse(json);
            window.PENDING_POPTAVKA_Z_ODKAZU = true;
            // Přihlášení přes Google i potvrzovací e-mail stránku přesměrují bez parametru,
            // proto poptávku uložíme, aby o ni zákazník nepřišel.
            try { localStorage.setItem(KLIC, JSON.stringify({ t: Date.now(), data: window.PENDING_POPTAVKA })); } catch(e){}
        } catch(e) { console.warn('Nepodařilo se načíst data poptávky z landing page:', e); }
    } else {
        try {
            const raw = localStorage.getItem(KLIC);
            if (raw) {
                const ulozeno = JSON.parse(raw);
                if (ulozeno && ulozeno.data && (Date.now() - ulozeno.t) < PLATNOST_MS) {
                    window.PENDING_POPTAVKA = ulozeno.data;
                } else {
                    localStorage.removeItem(KLIC);
                }
            }
        } catch(e) {}
    }
})();

// === START APLIKACE A KONTROLA SESSION ===
window.addEventListener('load', async () => {
    if (window.sb) {
        const { data: { session } } = await window.sb.auth.getSession();
        if (session && session.user) {
            window.APP_USER = session.user;
            let pendingRole = null;
            try { pendingRole = localStorage.getItem("remexo_pending_role"); } catch(e){}
            if (pendingRole && pendingRole !== session.user.user_metadata?.role) {
                window.APP_ROLE = pendingRole;
                try { await window.sb.auth.updateUser({ data: { role: pendingRole } }); } catch(e){}
            } else {
                window.APP_ROLE = session.user.user_metadata?.role || "customer";
            }
            try { localStorage.removeItem("remexo_pending_role"); } catch(e){}
            const name = session.user.user_metadata?.full_name || "Uživatel";
            const authEl = document.getElementById("auth-screen");
            if (authEl) authEl.classList.add("hidden");
            const appEl = document.getElementById("main-app");
            if (appEl) {
                appEl.classList.remove("hidden");
                appEl.style.opacity = "1";
            }
            // Role musí být i v profiles - administrace a notifikace se ptají
            // tabulky, ne tokenu. U starších účtů tam chyběla.
            try {
                // Jméno se zapisuje přímo, role přes zmen_roli() -
                // sloupec role hlídá spouštěč a přímý zápis odmítne.
                // Update, ne upsert. Řádek v profiles zakládá spouštěč při
                // registraci, takže tu nic vkládat nepotřebujeme - a upsert
                // by po klientovi chtěl právo INSERT, které schválně nemá.
                await window.sb.from("profiles")
                    .update({ full_name: name })
                    .eq("id", session.user.id);
                await window.sb.rpc("zmen_roli", { p_role: window.APP_ROLE });
            } catch (e) { /* nesmí zabránit přihlášení */ }

            window.initApp(window.APP_ROLE, name);
            // Aplikace je vykreslená - není důvod dál držet úvodní obrazovku
            if (window.skryjLoader) window.skryjLoader();
        } else {
            if (window.PENDING_POPTAVKA && window.PENDING_POPTAVKA_Z_ODKAZU && window.goToAuth) {
                // Přišel z landing page s poptávkou – rovnou na přihlášení jako zákazník
                window.goToAuth('customer');
            } else {
                const roleSelect = document.getElementById("view-role-select");
                if (roleSelect) roleSelect.classList.remove("hidden");
            }
        }
    } else {
        const roleSelect = document.getElementById("view-role-select");
        if (roleSelect) roleSelect.classList.remove("hidden");
    }
});

// === HLAVNÍ INICIALIZACE MODULŮ ===
window.initApp = function(role, name) {
    const avatarUrl = "https://api.dicebear.com/7.x/avataaars/svg?seed=" + encodeURIComponent(name) + "&backgroundColor=" + (role==="customer"?"f59e0b":"0f172a");
    const el = (id) => document.getElementById(id);
    
    if(el("user-name")) el("user-name").innerText = name;
    if(el("user-role-lbl")) el("user-role-lbl").innerText = role==="customer"?"Zákazník":"Řemeslník";
    
    const savedAv = window.APP_USER?.user_metadata?.avatar_url;
    // Facebook URL už obsahuje parametry (?asid=...&hash=...), proto "&" místo druhého "?"
    const displayAv = savedAv ? (savedAv + (savedAv.indexOf("?") === -1 ? "?" : "&") + "v=" + (window.APP_USER?.updated_at||Date.now())) : avatarUrl;
    // Fotka z Facebooku/Googlu může vypršet - při chybě spadne na výchozí avatar
    const avatarFallback = (img) => { if (img) img.onerror = function(){ this.onerror = null; this.src = avatarUrl; }; };
    avatarFallback(el("user-avatar"));
    avatarFallback(el("prof-avatar-img"));
    if(el("user-avatar")) el("user-avatar").src = displayAv;
    
    const tt = el("theme-toggle");
    const uiTheme = () => {
        const d = document.documentElement.classList.contains("dark");
        if (el("theme-toggle-dark-icon")) el("theme-toggle-dark-icon").classList.toggle("hidden", d);
        if (el("theme-toggle-light-icon")) el("theme-toggle-light-icon").classList.toggle("hidden", !d);
    };
    uiTheme();

    if (tt && !tt.dataset.boundTheme) {
        tt.dataset.boundTheme = "1";
        tt.addEventListener("click", () => {
            document.documentElement.classList.toggle("dark");
            try { if (window.localStorage) window.safeStorageSet("color-theme", document.documentElement.classList.contains("dark") ? "dark" : "light"); } catch (e) {}
            uiTheme();
        });
    }

    if (role === "customer" && window.initCustomer) window.initCustomer(name); 
    else if (window.initCraftsman) window.initCraftsman(name);

    setTimeout(() => {
        if(window.APP_USER) {
            const meta = window.APP_USER.user_metadata || {};
            ["prof-name","prof-email","prof-phone","prof-city","prof-bio"].forEach(id => {
                const pel = el(id); if(!pel) return;
                if(id==="prof-name") pel.value = name;
                else if(id==="prof-email") pel.value = window.APP_USER.email||"";
                else if(id==="prof-phone") pel.value = meta.phone||"";
                else if(id==="prof-city") pel.value = meta.city||"";
                else if(id==="prof-bio") pel.value = meta.bio||"";
            });
            if(el("prof-avatar-img")) el("prof-avatar-img").src = displayAv;
            if(el("prof-role-badge")) el("prof-role-badge").innerText = role==="customer"?"Zákazník":"Řemeslník";
            // IČO a stav ověření se čtou z databáze, ne z tokenu
            if(role !== "customer" && window.nactiOvereni) window.nactiOvereni();
            if(window.nactiEmailyNastaveni) window.nactiEmailyNastaveni();
        }
    }, 100);

    setTimeout(async () => {
        // Základnu řemeslníka potřebujeme dřív než tržiště, jinak by se
        // karty vykreslily bez vzdálenosti a musely se překreslovat.
        if (role !== "customer" && window.nactiPolohuRemeslnika) {
            await window.nactiPolohuRemeslnika();
        }
        if (role==="customer") { 
            if (window.loadCustomerRequestsFromDB) await window.loadCustomerRequestsFromDB(); 
            if (window.loadCustomerConversations) await window.loadCustomerConversations(); 
        } else { 
            if (window.loadCraftsmanJobsFromDB) await window.loadCraftsmanJobsFromDB(); 
            if (window.loadCraftsmanConversations) await window.loadCraftsmanConversations(); 
            if (window.loadMarketFromDB) await window.loadMarketFromDB(); 
        }
        
        // AKTIVACE NOTIFIKACÍ
        if (window.initGlobalNotifications) window.initGlobalNotifications();
    }, 500);

    if (window.showToast) {
        setTimeout(() => window.showToast("Vítej, " + name + "! 👋", "Aplikace je připravena.", "success"), 600);
    }

    // Pokud uživatel přišel z landing page s rozpracovanou poptávkou, předvyplníme ji
    if (role === "customer" && window.PENDING_POPTAVKA && window.applyPendingPoptavka) {
        setTimeout(() => window.applyPendingPoptavka(), 900);
    }
};
