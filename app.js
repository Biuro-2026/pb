(function () {
  "use strict";
  var TESTOWE = (typeof REZERWACJE !== "undefined") ? REZERWACJE : [];

  // =====================================================================
  // SEJF: szyfrowanie (AES-GCM 256, klucz z hasła przez PBKDF2-SHA256)
  // Hasło nie jest nigdzie zapisywane. W pamięci strony jest tylko klucz,
  // do momentu blokady.
  // =====================================================================
  var KLUCZ_LS = "pb.sejf.v1";
  var ITER = 600000;
  var sesja = null;      // { klucz, sol, iter, stan, demo }
  var ostatniSejf = "";  // zaszyfrowany stan (ten sam, co w pamięci telefonu) - do kopii

  function b64(u8) { var s = ""; for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function zB64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function lsCzytaj() { try { return window.localStorage.getItem(KLUCZ_LS); } catch (e) { return null; } }
  function lsZapisz(v) { try { window.localStorage.setItem(KLUCZ_LS, v); return true; } catch (e) { return false; } }
  function lsUsun() { try { window.localStorage.removeItem(KLUCZ_LS); } catch (e) {} }
  var pamiecDziala = (function () { try { var k = "pb.test"; localStorage.setItem(k, "1"); localStorage.removeItem(k); return true; } catch (e) { return false; } })();

  async function kluczZHasla(haslo, sol, iter) {
    var baza = await crypto.subtle.importKey("raw", new TextEncoder().encode(haslo), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: sol, iterations: iter, hash: "SHA-256" }, baza,
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function zaszyfruj(s) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, s.klucz, new TextEncoder().encode(JSON.stringify(s.stan)));
    return JSON.stringify({ pb: "sejf", v: 1, kdf: "PBKDF2-SHA256", iter: s.iter, sol: b64(s.sol), iv: b64(iv), dane: b64(new Uint8Array(ct)) });
  }
  function sprawdzSejf(tekst) {
    var o = JSON.parse(tekst);
    if (!o || o.pb !== "sejf" || o.v !== 1 || typeof o.sol !== "string" || typeof o.iv !== "string" || typeof o.dane !== "string") throw new Error("format");
    if (!(o.iter >= 100000 && o.iter <= 5000000)) throw new Error("format");
    return o;
  }
  async function odszyfruj(tekst, haslo) {
    var o = sprawdzSejf(tekst), sol = zB64(o.sol);
    var k = await kluczZHasla(haslo, sol, o.iter);
    var pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: zB64(o.iv) }, k, zB64(o.dane)); // złe hasło = wyjątek
    var stan = JSON.parse(new TextDecoder().decode(pt));
    return { klucz: k, sol: sol, iter: o.iter, stan: normalizuj(stan), demo: false };
  }
  function normalizuj(s) {
    s = s || {};
    return { rezerwacje: Array.isArray(s.rezerwacje) ? s.rezerwacje : [], zmiany: s.zmiany || {}, import: s.import || null,
      goscie: s.goscie || {},   // dane gości z odesłanych kart: { nr_rezerwacji: [osoba, ...] }
      ses: s.ses || {} };       // ustawienia SES: { kody: { id_lokalu: kod }, tipoPago, godzWejscia, godzWyjscia }
  }
  async function zapisz() {
    if (!sesja || sesja.demo) return true;
    ostatniSejf = await zaszyfruj(sesja);
    return lsZapisz(ostatniSejf);
  }

  // =====================================================================
  // EKRAN BLOKADY
  // =====================================================================
  var $ = function (id) { return document.getElementById(id); };
  var kopiaDoPrzywrocenia = null;

  function pokazBlokade() {
    $("app").hidden = true;
    $("blokada").hidden = false;
    ["dzis-jutro", "obiekty", "do-zrobienia", "anulowane", "komunikat"].forEach(function (id) { $(id).innerHTML = ""; });
    $("komunikat").style.display = "none";
    $("szukaj").value = "";
    zamknijEdycje(); zamknijOkno();
    var jest = !!lsCzytaj();
    $("f-nowe").hidden = jest || !!kopiaDoPrzywrocenia;
    $("f-haslo").hidden = !jest && !kopiaDoPrzywrocenia;
    $("p-usun").hidden = !jest;
    $("t-haslo").textContent = kopiaDoPrzywrocenia ? "Wpisz hasło kopii zapasowej" : "Wpisz hasło";
    $("p-haslo").textContent = kopiaDoPrzywrocenia ? "Przywróć kopię" : "Odblokuj";
    $("p-anuluj-kopie").hidden = !kopiaDoPrzywrocenia;
    ["h-haslo", "h-nowe1", "h-nowe2"].forEach(function (id) { $(id).value = ""; });
    $("b-haslo").textContent = ""; $("b-nowe").textContent = "";
    $("info-pamiec").textContent = pamiecDziala ? "" :
      "Uwaga: ta przeglądarka nie pozwala tej stronie zapisywać danych. Po zamknięciu trzeba będzie przywrócić kopię zapasową albo wczytać wydruk ponownie.";
  }
  function zablokuj() { sesja = null; pokazBlokade(); }

  $("f-nowe").addEventListener("submit", async function (e) {
    e.preventDefault();
    var a = $("h-nowe1").value, b = $("h-nowe2").value;
    if (a.length < 8) { $("b-nowe").textContent = "Hasło musi mieć co najmniej 8 znaków."; return; }
    if (a !== b) { $("b-nowe").textContent = "Hasła się różnią."; return; }
    $("b-nowe").textContent = "Chwilę…";
    var sol = crypto.getRandomValues(new Uint8Array(16));
    sesja = { klucz: await kluczZHasla(a, sol, ITER), sol: sol, iter: ITER, stan: normalizuj(null), demo: false };
    await zapisz();
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (x) {}
    otworz();
    pokazKomunikat("Hasło ustawione. Teraz wczytaj wydruk z Bookinga (przycisk u góry).");
  });

  $("f-haslo").addEventListener("submit", async function (e) {
    e.preventDefault();
    var h = $("h-haslo").value;
    if (!h) return;
    $("b-haslo").textContent = "Chwilę…"; $("p-haslo").disabled = true;
    try {
      if (kopiaDoPrzywrocenia) {
        var s = await odszyfruj(kopiaDoPrzywrocenia, h);
        sesja = s; kopiaDoPrzywrocenia = null;
        var ok = await zapisz();
        otworz();
        pokazKomunikat("Przywrócono kopię: rezerwacji " + sesja.stan.rezerwacje.length + "." + (ok ? "" : " Uwaga: nie udało się zapisać w pamięci telefonu."));
      } else {
        sesja = await odszyfruj(lsCzytaj(), h);
        ostatniSejf = lsCzytaj();
        otworz();
      }
    } catch (x) {
      $("b-haslo").textContent = (x && x.message === "format") ? "To nie jest plik kopii z tego dashboardu." : "Złe hasło.";
    }
    $("p-haslo").disabled = false; $("h-haslo").value = "";
  });

  $("plik-kopia").addEventListener("change", async function () {
    var f = this.files && this.files[0]; this.value = "";
    if (!f) return;
    try {
      var t = await f.text(); sprawdzSejf(t);
      if (lsCzytaj() && !confirm("Przywrócenie kopii zastąpi dane zapisane teraz w tym telefonie. Kontynuować?")) return;
      kopiaDoPrzywrocenia = t;
      pokazBlokade(); $("h-haslo").focus();
    } catch (x) { alert("To nie jest plik kopii zapasowej z tego dashboardu."); }
  });
  $("p-anuluj-kopie").addEventListener("click", function () { kopiaDoPrzywrocenia = null; pokazBlokade(); });
  $("p-demo").addEventListener("click", function () {
    sesja = { demo: true, stan: normalizuj({ rezerwacje: JSON.parse(JSON.stringify(TESTOWE)) }) };
    otworz();
  });
  $("p-usun").addEventListener("click", function () {
    if (!confirm("Usunąć zaszyfrowane rezerwacje z tego telefonu? Tego nie da się cofnąć (chyba że masz plik kopii zapasowej i jego hasło).")) return;
    lsUsun(); ostatniSejf = ""; pokazBlokade();
  });

  // Automatyczna blokada: 10 minut bez dotknięcia albo powrót do strony po ponad 3 minutach
  var ostatniRuch = Date.now(), ukryto = 0;
  ["pointerdown", "keydown", "scroll"].forEach(function (ev) { document.addEventListener(ev, function () { ostatniRuch = Date.now(); }, { passive: true }); });
  setInterval(function () { if (sesja && Date.now() - ostatniRuch > 10 * 60000) zablokuj(); }, 30000);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) ukryto = Date.now();
    else if (sesja && ukryto && Date.now() - ukryto > 3 * 60000) zablokuj();
  });
  $("p-zablokuj").addEventListener("click", zablokuj);

  // =====================================================================
  // DASHBOARD
  // =====================================================================
  function naTekst(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function zTekstu(s) { var c = s.split("-"); return new Date(Number(c[0]), Number(c[1]) - 1, Number(c[2])); }
  function dodajDni(s, n) { var d = zTekstu(s); d.setDate(d.getDate() + n); return naTekst(d); }
  function roznicaDni(od, doDnia) {
    var a = zTekstu(od), b = zTekstu(doDnia);
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  }
  var DNI = ["niedziela", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota"];
  function ladnaData(s) { var d = zTekstu(s); return DNI[d.getDay()] + ", " + String(d.getDate()).padStart(2, "0") + "." + String(d.getMonth() + 1).padStart(2, "0") + "." + d.getFullYear(); }
  function krotkaData(s) { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return "?"; var d = zTekstu(s); return String(d.getDate()).padStart(2, "0") + "." + String(d.getMonth() + 1).padStart(2, "0"); }
  function dataPelna(s) { var c = (s || "").split("-"); return c.length === 3 ? c[2] + "." + c[1] + "." + c[0] : ""; }
  function dataPL(s) { var c = (s || "").split("-"); return c.length === 3 ? c[2] + "/" + c[1] + "/" + c[0] : ""; }
  var param = new URLSearchParams(location.search).get("dzis");
  var DZIS, JUTRO;

  function esc(t) { return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  var lokalWgId = {};
  LOKALE.forEach(function (l) { lokalWgId[l.id_lokalu] = l; });
  function lokal(r) { return lokalWgId[r.id_lokalu] || { nazwa_robocza: r.id_lokalu + " (brak w liście lokali)", check_in: "", check_out: "", konto_ses: "Brak konta SES" }; }
  function czyAnulowana(r) { if (r.status) return r.status === "anulowana"; return /anulowan/i.test(r.uwagi || ""); }

  // Rezerwacje z importu + zmiany wpisane w telefonie (zmiany przeżywają kolejny import)
  var REZ = [], rezWgNr = {};
  function zlozRezerwacje() {
    var z = sesja.stan.zmiany || {};
    REZ = sesja.stan.rezerwacje.map(function (r) { return Object.assign({}, r, z[r.id_rezerwacji] || {}); });
    rezWgNr = {}; REZ.forEach(function (r) { rezWgNr[r.id_rezerwacji] = r; });
  }

  // ---------- wiadomości ----------
  function dataGosc(s) { var c = (s || "").split("-"); return c.length === 3 ? c[2] + "." + c[1] + "." + c[0] : ""; }
  function tekstWiadomosci(rodzaj, r) {
    var wzory = (typeof WIADOMOSCI !== "undefined" && WIADOMOSCI[rodzaj]) || {};
    var wzor = wzory[r.jezyk] || wzory.en || "";
    return wzor.replace(/\{od\}/g, dataGosc(r.przyjazd)).replace(/\{do\}/g, dataGosc(r.wyjazd)).replace(/\{nr\}/g, r.id_rezerwacji);
  }
  function numerWA(tel) { return String(tel || "").replace(/[^\d]/g, ""); }
  var teksty = {};
  function bNr(r) { return esc(r.id_rezerwacji); }
  function przyciskiKarty(rodzaj, odhacz) {
    return function (r) {
      var tekst = tekstWiadomosci(rodzaj, r), klucz = rodzaj + "|" + r.id_rezerwacji;
      teksty[klucz] = tekst;
      var nr = numerWA(r.telefon);
      var wa = nr ? '<a class="wa" href="https://wa.me/' + nr + "?text=" + encodeURIComponent(tekst) + '">WhatsApp</a>'
                  : '<button class="wylaczony" data-edytuj="' + bNr(r) + '">WhatsApp: dopisz telefon</button>';
      return '<div class="tel">Tel.: ' + (r.telefon ? esc(r.telefon) : "brak") + " · język: " + esc((r.jezyk || "?").toUpperCase()) + "</div>" +
        '<div class="akcje"><button class="wa" data-pdf="' + bNr(r) + '">Udostępnij kartę</button>' + wa +
        '<button data-kopiuj="' + esc(klucz) + '">Kopiuj tekst</button>' + (odhacz || "") + "</div>";
    };
  }
  function przyciskOdhacz(r, pole, wartosc, napis) {
    return '<button class="odhacz" data-odhacz="' + bNr(r) + '" data-pole="' + pole + '" data-wartosc="' + esc(wartosc) + '">✓ ' + napis + "</button>";
  }
  function kopiuj(tekst, przycisk) {
    function ok() { var s = przycisk.textContent; przycisk.textContent = "Skopiowano ✓"; przycisk.classList.add("ok"); setTimeout(function () { przycisk.textContent = s; przycisk.classList.remove("ok"); }, 2000); }
    function awaryjnie() { var t = document.createElement("textarea"); t.value = tekst; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); ok(); } catch (e) { alert(tekst); } document.body.removeChild(t); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tekst).then(ok, awaryjnie); else awaryjnie();
  }
  function kiedy(r) {
    var n = roznicaDni(DZIS, r.przyjazd);
    if (n === 0) return '<span class="znak pilne">przyjazd dziś</span>';
    if (n === 1) return '<span class="znak pilne">przyjazd jutro</span>';
    if (n > 1) return '<span class="znak info">za ' + n + " dni</span>";
    return '<span class="znak info">gość na miejscu</span>';
  }
  function godzinaPrzyjazdu(r) {
    var l = lokal(r);
    if (!r.godzina_przyjazdu) return '<span class="znak uwaga">brak godziny</span>';
    var h = '<span class="godz">' + esc(r.godzina_przyjazdu) + "</span>";
    if (l.check_in && r.godzina_przyjazdu < l.check_in) h += '<span class="znak uwaga">przed check-in (' + esc(l.check_in) + ")</span>";
    return h;
  }
  function osoby(n) { n = Number(n); if (n === 1) return "1 osoba"; if (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) return n + " osoby"; return n + " osób"; }
  function osobyRez(r) { var t = osoby(r.liczba_osob), d = Number(r.dzieci) || 0; if (d > 0) t += " (" + (Number(r.dorosli) || 0) + " dor. + " + d + " dz.)"; return t; }
  function zarez(r) { if (!r.data_rezerwacji) return ""; return " · zarezerwowano " + dataPelna(r.data_rezerwacji); }
  function poUwagach(r) { return r.uwagi ? '<div class="szczegoly">Uwagi: ' + esc(r.uwagi) + "</div>" : ""; }
  function wgPrzyjazdu(a, b) { return a.przyjazd < b.przyjazd ? -1 : a.przyjazd > b.przyjazd ? 1 : 0; }
  function edytuj(r) { return '<button data-edytuj="' + bNr(r) + '">Edytuj</button>'; }

  function rysuj() {
    DZIS = (param && /^\d{4}-\d{2}-\d{2}$/.test(param)) ? param : naTekst(new Date());
    JUTRO = dodajDni(DZIS, 1);
    zlozRezerwacje();
    var aktywne = REZ.filter(function (r) { return !czyAnulowana(r); });
    var anulowane = REZ.filter(czyAnulowana);

    var tryb = $("tryb");
    if (sesja.demo) {
      tryb.textContent = "DEMO · dane testowe (wymyślone), zmiany nie są zapisywane";
      tryb.classList.remove("prawdziwe");
      $("p-import").hidden = true; $("p-kopia").hidden = true;
      $("p-zablokuj").textContent = "Zakończ demo";
      $("stopka").textContent = "Demo na wymyślonych rezerwacjach.";
    } else {
      var im = sesja.stan.import;
      tryb.textContent = "DANE PRAWDZIWE · zaszyfrowane w tym telefonie" + (im ? " · import " + im.czas : " · brak importu");
      tryb.classList.add("prawdziwe");
      $("p-import").hidden = false; $("p-kopia").hidden = false;
      $("p-zablokuj").textContent = "Zablokuj";
      $("stopka").textContent = "Dane tylko w tym telefonie, zaszyfrowane hasłem. Rezerwacji: " + REZ.length + ". Blokada sama po 10 minutach bez dotknięcia." +
        (pamiecDziala ? "" : " Uwaga: ta przeglądarka nie zapisuje danych na stałe, zrób kopię zapasową.");
    }
    $("naglowek-data").textContent = "Dziś: " + ladnaData(DZIS) + (param ? "  (data testowa z adresu)" : "");

    // ---------- Dziś i jutro ----------
    function pozPrzyjazd(r) {
      var l = lokal(r);
      return '<div class="poz"><div class="glowna">' + esc(l.nazwa_robocza) + "</div>" +
        "<div>" + osobyRez(r) + " · przyjazd " + godzinaPrzyjazdu(r) + "</div>" +
        '<div class="szczegoly">' + esc(r.gosc) + " · " + esc(r.id_rezerwacji) + zarez(r) +
        (r.transport_lotnisko === "tak" ? " · transport z lotniska" : "") + "</div>" + poUwagach(r) +
        '<div class="akcje">' + edytuj(r) + "</div></div>";
    }
    function pozWyjazd(r) {
      var l = lokal(r);
      return '<div class="poz"><div class="glowna">' + esc(l.nazwa_robocza) + "</div>" +
        "<div>" + osobyRez(r) + ' · check-out do <span class="godz">' + esc(l.check_out || "?") + "</span></div>" +
        '<div class="szczegoly">' + esc(r.gosc) + " · " + esc(r.id_rezerwacji) + "</div></div>";
    }
    function lista(rez, fn, pusty) { return rez.length ? rez.map(fn).join("") : '<div class="pusto">' + pusty + "</div>"; }
    function blokDnia(tytul, dzien) {
      var przy = aktywne.filter(function (r) { return r.przyjazd === dzien; }).sort(function (a, b) { return (a.godzina_przyjazdu || "99") < (b.godzina_przyjazdu || "99") ? -1 : 1; });
      var wyj = aktywne.filter(function (r) { return r.wyjazd === dzien; });
      return '<div class="dzien"><h3>' + tytul + " – " + ladnaData(dzien) + '</h3><div class="siatka">' +
        '<div class="karta"><h3>Przyjazdy<span class="licznik' + (przy.length ? "" : " zero") + '">' + przy.length + "</span></h3>" + lista(przy, pozPrzyjazd, "Brak przyjazdów") + "</div>" +
        '<div class="karta"><h3>Wyjazdy<span class="licznik' + (wyj.length ? "" : " zero") + '">' + wyj.length + "</span></h3>" + lista(wyj, pozWyjazd, "Brak wyjazdów") + "</div>" +
        "</div></div>";
    }
    $("dzis-jutro").innerHTML = blokDnia("Dziś", DZIS) + blokDnia("Jutro", JUTRO);

    // ---------- Do zrobienia ----------
    var biezace = aktywne.filter(function (r) { return r.wyjazd >= DZIS; }).sort(wgPrzyjazdu);
    function pozZadanie(r, dodatek) {
      var l = lokal(r);
      return '<div class="poz"><div class="glowna">' + esc(r.gosc) + kiedy(r) + "</div>" +
        '<div class="szczegoly">' + esc(l.nazwa_robocza) + " · " + krotkaData(r.przyjazd) + "–" + krotkaData(r.wyjazd) +
        " · " + osobyRez(r) + " · " + esc(r.id_rezerwacji) + zarez(r) + "</div>" +
        (dodatek ? "<div>" + dodatek(r) + "</div>" : "") + "</div>";
    }
    function kartaZadania(tytul, rez, dodatek) {
      return '<div class="karta"><h3>' + tytul + '<span class="licznik' + (rez.length ? "" : " zero") + '">' + rez.length + "</span></h3>" +
        (rez.length ? rez.map(function (r) { return pozZadanie(r, dodatek); }).join("") : '<div class="pusto">Nic do zrobienia</div>') + "</div>";
    }
    var ankietaWyslij = biezace.filter(function (r) { return r.ankieta === "niewysłana"; });
    var ankietaCzeka = biezace.filter(function (r) { return r.ankieta === "wysłana"; });
    var ses = biezace.filter(function (r) { return r.ses === "do zgłoszenia"; });
    var transport = biezace.filter(function (r) { return r.transport_lotnisko === "tak" && r.transport_ok !== "tak"; });
    var info = biezace.filter(function (r) { return r.info_wyslane === "nie"; });

    // SES: jeden plik XML na apartament (kod lokalu z SES), dane gości z odesłanych kart
    var wgLokalu = {};
    ses.forEach(function (r) { (wgLokalu[r.id_lokalu] = wgLokalu[r.id_lokalu] || []).push(r); });
    var sesHtml = '<div class="karta"><h3>Zgłoś do SES<span class="licznik' + (ses.length ? "" : " zero") + '">' + ses.length + "</span></h3>" +
      '<div class="akcje"><label class="przycisk wa">Wczytaj kartę gościa<input type="file" data-plik-karta accept=".pdf,application/pdf" multiple hidden></label>' +
      '<button data-ses-ustawienia="1">Ustawienia SES</button></div>';
    if (!ses.length) sesHtml += '<div class="pusto">Nic do zrobienia</div>';
    Object.keys(wgLokalu).sort(function (a, b) { return lokal({ id_lokalu: a }).nazwa_robocza.localeCompare(lokal({ id_lokalu: b }).nazwa_robocza, "es"); }).forEach(function (idL) {
      var lista = wgLokalu[idL], kod = (sesja.stan.ses.kody || {})[idL] || "";
      var gotowe = lista.filter(function (r) { return stanSes(r).gotowa; }).length;
      sesHtml += "<h4>" + esc(lokal({ id_lokalu: idL }).nazwa_robocza) + " · kod SES: " + (kod ? esc(kod) : '<span class="znak uwaga">brak</span>') + "</h4>" +
        lista.map(function (r) {
          return pozZadanie(r, function (x) {
            var st = stanSes(x);
            return '<div class="szczegoly">' + st.opis + "</div>" +
              '<div class="akcje"><button data-ses-sprawdz="' + bNr(x) + '">' + (st.kart ? "Sprawdź dane gości" : "Dane gości") + "</button>" +
              przyciskOdhacz(x, "ses", "zgłoszone", "zgłoszone") + edytuj(x) + "</div>";
          });
        }).join("") +
        '<div class="akcje"><button class="wa" data-ses-plik="' + esc(idL) + '"' + (gotowe ? "" : " disabled") + ">Plik do SES (" + gotowe + " z " + lista.length + ")</button></div>";
    });
    sesHtml += "</div>";

    var kartaWyslij = przyciskiKarty("karta"), kartaPrzyp = przyciskiKarty("przypomnienie");
    $("do-zrobienia").innerHTML =
      kartaZadania("Wyślij kartę rejestracyjną", ankietaWyslij, function (r) { return kartaWyslij(r).replace(/<\/div>$/, przyciskOdhacz(r, "ankieta", "wysłana", "wysłana") + edytuj(r) + "</div>"); }) +
      kartaZadania("Karta niewypełniona: przypomnij", ankietaCzeka, function (r) { return kartaPrzyp(r).replace(/<\/div>$/, przyciskOdhacz(r, "ankieta", "wypełniona", "wypełniona") + edytuj(r) + "</div>"); }) +
      sesHtml +
      kartaZadania("Potwierdź transport z lotniska", transport, function (r) { return "Przyjazd: " + godzinaPrzyjazdu(r) + '<div class="akcje">' + przyciskOdhacz(r, "transport_ok", "tak", "potwierdzony") + edytuj(r) + "</div>"; }) +
      kartaZadania("Wyślij informacje o przyjeździe", info, function (r) { return '<div class="akcje">' + przyciskOdhacz(r, "info_wyslane", "tak", "wysłane") + edytuj(r) + "</div>"; });

    // ---------- Anulowane ----------
    $("anulowane").innerHTML = anulowane.length ? anulowane.map(function (r) {
      var l = lokal(r);
      return '<div class="poz"><div class="glowna">' + esc(r.gosc) + " · " + esc(l.nazwa_robocza) + "</div>" +
        '<div class="szczegoly">' + krotkaData(r.przyjazd) + "–" + krotkaData(r.wyjazd) + " · " + osobyRez(r) + " · " + esc(r.id_rezerwacji) + "</div>" + poUwagach(r) + "</div>";
    }).join("") : '<div class="pusto">Brak anulowanych rezerwacji</div>';

    rysujObiekty();
    $("obiekty-licznik").textContent = LOKALE.length;
  }

  // ---------- Apartamenty i rezerwacje (wyszukiwarka) ----------
  function bezOgonkow(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l"); }
  function tekstSzukania(r, l) {
    return bezOgonkow([r.gosc, r.id_rezerwacji, l ? l.nazwa_robocza : r.id_lokalu, r.id_lokalu,
      dataPelna(r.przyjazd), dataPelna(r.wyjazd), krotkaData(r.przyjazd), krotkaData(r.wyjazd), r.telefon].join(" "));
  }
  function podswietl(t, q) {
    var e = esc(t); if (!q) return e;
    var i = bezOgonkow(t).indexOf(q); if (i < 0) return e;
    return esc(t.slice(0, i)) + "<mark>" + esc(t.slice(i, i + q.length)) + "</mark>" + esc(t.slice(i + q.length));
  }
  function wierszRez(r, q) {
    var anul = czyAnulowana(r), bezDat = !r.przyjazd || !r.wyjazd, minela = !anul && !bezDat && r.wyjazd < DZIS;
    return '<div class="poz-mala' + (anul ? " anul" : "") + (minela ? " minela" : "") + '">' +
      '<div class="rez-gora"><span><b>' + krotkaData(r.przyjazd) + "–" + krotkaData(r.wyjazd) + "</b>" +
        ((r.przyjazd || "").slice(0, 4) && r.przyjazd.slice(0, 4) !== DZIS.slice(0, 4) ? " " + r.przyjazd.slice(0, 4) : "") +
        (anul ? ' <span class="znak uwaga">anulowana</span>' : "") +
        (bezDat ? ' <span class="znak pilne">brak dat w imporcie</span>' : "") +
        (minela ? ' <span class="znak info">zakończona</span>' : "") +
        (!anul && r.przyjazd <= DZIS && r.wyjazd > DZIS ? ' <span class="znak pilne">teraz</span>' : "") +
      "</span><span class=\"linki\">" + (anul ? "" : '<button data-pdf="' + bNr(r) + '">Udostępnij kartę</button>') + '<button data-edytuj="' + bNr(r) + '">Edytuj</button></span>' +
      "</div>" +
      "<div>" + podswietl(r.gosc || "(brak nazwiska)", q) + " · " + osobyRez(r) + "</div>" +
      '<div class="szczegoly">nr ' + podswietl(r.id_rezerwacji, q) + zarez(r) + (r.telefon ? " · tel. " + esc(r.telefon) : "") + "</div></div>";
  }
  function rysujObiekty() {
    if (!sesja) return;
    var q = bezOgonkow($("szukaj").value.trim());
    var wszystkie = $("pokaz-wszystkie").checked || q.length > 0;
    var lista = REZ.filter(function (r) { return wszystkie || (!czyAnulowana(r) && r.wyjazd >= DZIS); }).sort(wgPrzyjazdu);
    var znalezione = 0, apartamenty = 0;
    function kartaObiektu(l, rez, nazwa, opis) {
      var trafNazwa = q && bezOgonkow(nazwa).indexOf(q) >= 0;
      var pasujace = q && !trafNazwa ? rez.filter(function (r) { return tekstSzukania(r, l).indexOf(q) >= 0; }) : rez;
      if (q && !trafNazwa && !pasujace.length) return "";
      znalezione += pasujace.length; if (pasujace.length) apartamenty++;
      var teraz = rez.filter(function (r) { return !czyAnulowana(r) && r.przyjazd <= DZIS && r.wyjazd > DZIS; })[0];
      var aktywnych = rez.filter(function (r) { return !czyAnulowana(r) && r.wyjazd >= DZIS; }).length;
      return '<div class="karta obiekt"><div class="obiekt-gora"><div>' +
        '<div class="glowna">' + podswietl(nazwa, trafNazwa ? q : "") + "</div>" +
        '<div class="szczegoly">' + opis + "</div>" +
        '<div class="licz">nadchodzące rezerwacje: ' + aktywnych + "</div></div>" +
        (l ? (teraz ? '<span class="znak pilne">zajęty</span>' : '<span class="znak info">wolny dziś</span>') : "") + "</div>" +
        (pasujace.length ? pasujace.map(function (r) { return wierszRez(r, q); }).join("") : '<div class="pusto">Brak rezerwacji</div>') + "</div>";
    }
    var html = LOKALE.slice().sort(function (a, b) { return a.nazwa_robocza.localeCompare(b.nazwa_robocza, "es"); }).map(function (l) {
      return kartaObiektu(l, lista.filter(function (r) { return r.id_lokalu === l.id_lokalu; }), l.nazwa_robocza, esc(l.miejscowosc || "") + " · Booking ID " + esc(l.id_lokalu));
    }).join("");
    var obce = lista.filter(function (r) { return !lokalWgId[r.id_lokalu]; });
    if (obce.length) html += kartaObiektu(null, obce, "Obiekty spoza listy apartamentów", "np. obiekty zamknięte na Bookingu");
    $("obiekty").innerHTML = html || '<div class="karta pusto">Nic nie znaleziono dla „' + esc($("szukaj").value) + "”.</div>";
    $("szukaj-wynik").textContent = q ? "Znaleziono rezerwacji: " + znalezione + " w apartamentach: " + apartamenty
      : "Rezerwacji na liście: " + lista.length + (wszystkie ? " (wszystkie)" : " (nadchodzące)");
  }
  $("szukaj").addEventListener("input", rysujObiekty);
  $("pokaz-wszystkie").addEventListener("change", rysujObiekty);

  function otworz() {
    $("blokada").hidden = true; $("app").hidden = false;
    ostatniRuch = Date.now();
    rysuj();
    window.scrollTo(0, 0);
  }

  // ---------- komunikaty ----------
  function pokazKomunikat(html, blad, surowy) {
    var k = $("komunikat");
    k.className = blad ? "blad" : "";
    k.innerHTML = '<button class="zamknij" aria-label="Zamknij">✕</button>' + (surowy ? html : esc(html));
    k.style.display = "block";
    k.querySelector(".zamknij").onclick = function () { k.style.display = "none"; };
    k.scrollIntoView({ block: "nearest" });
  }

  // ---------- kliknięcia w dashboardzie ----------
  document.addEventListener("click", async function (e) {
    var b;
    if ((b = e.target.closest("[data-kopiuj]"))) { kopiuj(teksty[b.getAttribute("data-kopiuj")] || "", b); return; }
    if ((b = e.target.closest("[data-edytuj]"))) { otworzEdycje(b.getAttribute("data-edytuj")); return; }
    if ((b = e.target.closest("[data-pdf]"))) { kartaPdf(rezWgNr[b.getAttribute("data-pdf")]); return; }
    if ((b = e.target.closest("[data-odhacz]"))) {
      var nr = b.getAttribute("data-odhacz"), zm = {};
      zm[b.getAttribute("data-pole")] = b.getAttribute("data-wartosc");
      await zmien(nr, zm);
      return;
    }
  });
  async function zmien(nr, zm) {
    if (!sesja) return;
    var z = sesja.stan.zmiany;
    z[nr] = Object.assign({}, z[nr] || {}, zm);
    var ok = await zapisz();
    rysuj();
    if (!ok) pokazKomunikat("Zmiana jest widoczna, ale nie udało się jej zapisać w pamięci telefonu. Zrób kopię zapasową.", true);
  }

  // ---------- edycja rezerwacji ----------
  var edytowany = null;
  var POLA = ["telefon", "jezyk", "godzina_przyjazdu", "transport_lotnisko", "transport_ok", "ankieta", "ses", "info_wyslane", "uwagi"];
  function otworzEdycje(nr) {
    var r = rezWgNr[nr]; if (!r) return;
    edytowany = nr;
    var f = $("f-edycja");
    $("e-tytul").textContent = (r.gosc || "(brak nazwiska)") + " · " + nr;
    $("e-opis").textContent = lokal(r).nazwa_robocza + " · " + krotkaData(r.przyjazd) + "–" + krotkaData(r.wyjazd) + " · " + osobyRez(r);
    POLA.forEach(function (p) { f.elements[p].value = r[p] == null ? "" : r[p]; });
    $("edycja").classList.add("otwarta");
  }
  function zamknijEdycje() { $("edycja").classList.remove("otwarta"); edytowany = null; }
  $("e-anuluj").addEventListener("click", zamknijEdycje);
  $("edycja").addEventListener("click", function (e) { if (e.target === this) zamknijEdycje(); });
  $("f-edycja").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!edytowany) return;
    var f = this, zm = {};
    POLA.forEach(function (p) { zm[p] = f.elements[p].value.trim(); });
    var nr = edytowany; zamknijEdycje();
    await zmien(nr, zm);
  });

  // ---------- karta rejestracyjna PDF (pola do wypełnienia) ----------
  var DANE = [
    ["Nombre / Name", true, ""], ["Primer apellido / Surname", true, ""], ["Segundo apellido / Second surname", false, ""],
    ["Fecha de nacimiento / Date of birth", true, "dd/mm/aaaa"], ["Nacionalidad / Nationality", true, ""], ["Sexo / Sex", false, ""],
    ["Tipo documento / Type of document", true, "DNI / Pasaporte / NIE-TIE"], ["Documento / Document number", true, ""],
    ["Soporte del documento / Document support no.", true, "only for Spain"], ["Teléfono / Phone", true, "+.."],
    ["Correo / Email", true, ""], ["Parentesco / Relationship", false, "if travelling with a minor"]
  ];
  var ADRES = [
    ["Dirección / Address", true, ""], ["Dirección adicional / Additional address", false, ""], ["País / Country", true, ""],
    ["Provincia / Province", true, "only for Spain"], ["Municipio / Town", true, ""], ["Código postal / Postcode", true, ""]
  ];
  // Zapis pliku w telefonie (nic nie idzie do internetu). Na claude.ai przez funkcję „downloads”,
  // na własnej stronie zwykłym pobraniem przeglądarki. Ten sam app.js działa w obu miejscach.
  var pobieranie = null;
  if (window.claude && window.claude.use) window.claude.use("downloads").then(function (d) { pobieranie = d; }).catch(function () {});
  async function zapiszPlik(nazwa, blob) {
    if (pobieranie) {
      try { await pobieranie.save({ filename: nazwa, data: blob }); return true; }
      catch (e) {
        var k = e && e.code;
        pokazKomunikat(k === "declined" ? "Anulowano zapis pliku." : k === "rate_limited" ? "Okno zapisu jest już otwarte, spróbuj za chwilę." :
          k === "host_unavailable" ? "Ta aplikacja nie zapisuje plików. Otwórz stronę w przeglądarce." : "Nie udało się zapisać pliku (" + (k || "błąd") + ").", k !== "declined");
        return false;
      }
    }
    try {
      var url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = nazwa; a.rel = "noopener"; a.style.display = "none";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      return true;
    } catch (e) {
      pokazKomunikat("Nie udało się zapisać pliku (" + ((e && e.name) || "błąd") + ").", true);
      return false;
    }
  }
  async function kartaPdf(r) {
    if (!r) return;
    var l = lokal(r);
    var dzieci = Math.max(0, Number(r.dzieci) || 0), dorosli = Number(r.dorosli);
    if (!dorosli && dorosli !== 0) dorosli = (Number(r.liczba_osob) || 1) - dzieci;
    dorosli = Math.max(dzieci > 0 ? 0 : 1, dorosli);
    var n = dorosli + dzieci, wieki = r.wiek_dzieci || [], osobyL = [];
    for (var k = 1; k <= n; k++) osobyL.push({ dziecko: k > dorosli, wiek: k > dorosli ? wieki[k - dorosli - 1] : undefined });
    var sklad = dorosli + (dorosli === 1 ? " adulto / adult" : " adultos / adults") + (dzieci ? " + " + dzieci + (dzieci === 1 ? " niño / child" : " niños / children") : "");
    var bajty = KartaPdf.zbuduj({ nr: r.id_rezerwacji, obiekt: l.nazwa_robocza, termin: dataPL(r.przyjazd) + " – " + dataPL(r.wyjazd), liczba: n, sklad: sklad, osoby: osobyL, maDzieci: dzieci > 0 });
    var nazwa = "Parte-de-viajeros-" + r.id_rezerwacji + ".pdf";
    var blob = new Blob([bajty], { type: "application/pdf" });
    // 1) Udostępnij (okno telefonu: WhatsApp, Mail…) - PDF w załączniku, tekst wiadomości w języku gościa.
    //    Wywołanie musi nastąpić od razu po dotknięciu przycisku (bez czekania), inaczej telefon odmawia.
    var plik = null, powod = "";
    try { plik = new File([blob], nazwa, { type: "application/pdf" }); } catch (x) { powod = "brak File"; }
    if (plik && navigator.share && navigator.canShare && navigator.canShare({ files: [plik] })) {
      try {
        await navigator.share({ files: [plik], title: nazwa, text: tekstWiadomosci("karta", r) });
        pokazKomunikat("Udostępniono kartę " + r.id_rezerwacji + ". Gdy gość ją dostał, odhacz „✓ wysłana”.");
        return;
      } catch (x) {
        if (x && x.name === "AbortError") { pokazKomunikat("Anulowano udostępnianie."); return; }
        powod = (x && x.name) || "błąd";
      }
    } else if (!powod) powod = !navigator.share ? "brak udostępniania w tym widoku" : "telefon nie udostępnia plików PDF";
    // 2) Awaryjnie: zapis pliku na telefonie
    if (await zapiszPlik(nazwa, blob))
      pokazKomunikat("Udostępnianie nie zadziałało w tym widoku (" + powod + "), więc zapisano " + nazwa + ". Wyślij go gościowi jako załącznik.");
  }

  // =====================================================================
  // SES.HOSPEDAJES: karty gości -> sprawdzenie -> plik XML (wgrywa Tomasz)
  // Dane gości są tylko w zaszyfrowanym stanie (sesja.stan.goscie). Nic nie jest wysyłane.
  // =====================================================================
  (function stylSes() {
    var st = document.createElement("style");
    st.textContent =
      ".akcje label.przycisk { font-size: 0.85em; font-weight: 700; padding: 8px 12px; border-radius: 8px; border: 1px solid #1d7a46; background: #1d7a46; color: #fff; cursor: pointer; }" +
      ".akcje button:disabled { opacity: 0.45; cursor: not-allowed; }" +
      "#okno-ses { position: fixed; inset: 0; background: rgba(0,0,0,0.45); display: none; align-items: flex-end; justify-content: center; z-index: 11; }" +
      "#okno-ses.otwarta { display: flex; }" +
      "#okno-ses .tresc { background: #fff; width: 100%; max-width: 640px; max-height: 94vh; overflow: auto; border-radius: 16px 16px 0 0; padding: 16px; }" +
      "#okno-ses fieldset { border: 1px solid var(--linia); border-radius: 10px; margin: 14px 0 0; padding: 4px 12px 12px; }" +
      "#okno-ses legend { font-weight: 700; padding: 0 6px; }" +
      "#okno-ses label { display: block; margin: 8px 0 0; font-size: 0.85em; color: var(--szary); }" +
      "#okno-ses input, #okno-ses select { display: block; width: 100%; font: inherit; padding: 7px 9px; border: 1px solid #8a919c; border-radius: 8px; margin-top: 3px; background: #fff; }" +
      "#okno-ses .zle input, #okno-ses .zle select { border: 2px solid var(--czerwony); background: #fff6f5; }" +
      "#okno-ses .bl { color: var(--czerwony); font-size: 0.85em; font-weight: 700; }" +
      "#okno-ses .ok-ses { color: var(--zielony); font-weight: 700; }" +
      "#okno-ses .dwa { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }" +
      "#okno-ses .przyciski { display: flex; gap: 10px; margin-top: 16px; position: sticky; bottom: -16px; background: #fff; padding: 10px 0 16px; }" +
      "#okno-ses .przyciski button { flex: 1; font: inherit; font-weight: 700; padding: 12px; border-radius: 10px; border: 1px solid var(--linia); background: #fff; cursor: pointer; }" +
      "#okno-ses .przyciski .zapisz { background: var(--tekst); color: #fff; border-color: var(--tekst); }" +
      "#okno-ses .usun { margin-top: 18px; font: inherit; font-size: 0.85em; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--czerwony); color: var(--czerwony); background: #fff; }";
    document.head.appendChild(st);
    var o = document.createElement("div"); o.id = "okno-ses"; o.innerHTML = '<div class="tresc"></div>';
    o.addEventListener("click", function (e) { if (e.target === o) zamknijOkno(); });
    document.body.appendChild(o);
  })();
  function zamknijOkno() { var o = $("okno-ses"); if (o) { o.classList.remove("otwarta"); o.querySelector(".tresc").innerHTML = ""; } }
  function okno(html) { var o = $("okno-ses"); o.querySelector(".tresc").innerHTML = html; o.classList.add("otwarta"); o.querySelector(".tresc").scrollTop = 0; return o.querySelector(".tresc"); }

  function ustawSes(r) {
    var u = sesja.stan.ses || {}, l = lokal(r);
    return { kod: (u.kody || {})[r.id_lokalu] || "", tipoPago: u.tipoPago || "",
      godzWejscia: r.godzina_przyjazdu || u.godzWejscia || l.check_in || "", godzWyjscia: u.godzWyjscia || l.check_out || "" };
  }
  function stanSes(r) {
    var os = (sesja.stan.goscie || {})[r.id_rezerwacji] || [];
    var kart = os.filter(function (o) { return o && (o.nombre || o.apellido1); }).length;
    var bl = SES.sprawdz(r, os, ustawSes(r));
    var gotowa = kart > 0 && bl.length === 0;
    var opis = !kart ? '<span class="znak uwaga">brak danych gości</span> (wczytaj odesłaną kartę)'
      : gotowa ? '<span class="znak info">gotowa do SES ✓</span> osób: ' + kart
      : 'osób z kart: ' + kart + " z " + (Number(r.liczba_osob) || "?") + ' · <span class="znak pilne">do poprawy: ' + bl.length + "</span>";
    return { kart: kart, bledy: bl, gotowa: gotowa, opis: opis };
  }

  // ---------- wczytanie odesłanych kart ----------
  async function wczytajKarty(pliki) {
    if (!sesja) return;
    var raport = [];
    for (var i = 0; i < pliki.length; i++) {
      var f = pliki[i], w;
      try { w = await SES.czytajKarte(new Uint8Array(await f.arrayBuffer()), f.name); }
      catch (x) { w = { ok: false, komunikat: "Nie udało się odczytać pliku (" + (x && x.name || "błąd") + ")." }; }
      var etyk = "Karta " + (w.nr || "(bez numeru)");
      if (!w.ok) { raport.push("<b>" + esc(etyk) + ":</b> " + esc(w.komunikat)); continue; }
      var r = rezWgNr[w.nr];
      if (!r) { raport.push("<b>" + esc(etyk) + ":</b> nie ma w telefonie rezerwacji o tym numerze. Wczytaj najpierw aktualny wydruk z Bookinga."); continue; }
      var stare = sesja.stan.goscie[w.nr] || [], nowe = stare.slice();
      w.osoby.forEach(function (o, j) {
        if (!(o.nombre || o.apellido1 || o.numero_documento)) return;          // pusta strona karty: zostaw, co było
        if (stare[j] && stare[j].codigo_municipio && o.pais === stare[j].pais) o.codigo_municipio = stare[j].codigo_municipio;
        nowe[j] = o;
      });
      sesja.stan.goscie[w.nr] = nowe;
      var z = sesja.stan.zmiany; z[w.nr] = Object.assign({}, z[w.nr] || {}, { ankieta: "wypełniona" });
      zlozRezerwacje();
      var st = stanSes(rezWgNr[w.nr]);
      raport.push("<b>" + esc(etyk) + "</b> (" + esc(lokal(r).nazwa_robocza) + "): osób " + st.kart + " z " + esc(r.liczba_osob) + ". " +
        (st.gotowa ? "Gotowa do SES ✓" : "Do poprawy: " + st.bledy.length + ' <button data-ses-sprawdz="' + bNr(r) + '">Sprawdź</button>'));
    }
    var ok = await zapisz();
    rysuj();
    pokazKomunikat(raport.join("<br>") +
      (ok ? "" : '<br><b style="color:var(--czerwony)">Nie udało się zapisać w pamięci telefonu.</b>') +
      (sesja.demo ? "<br>(demo: nic nie jest zapisywane)" : "<p>Dane gości są już zaszyfrowane w dashboardzie. Plik karty możesz usunąć z telefonu po zgłoszeniu do SES.</p>"), false, true);
  }
  document.addEventListener("change", function (e) {
    var inp = e.target.closest && e.target.closest("[data-plik-karta]");
    if (!inp) return;
    var pliki = Array.from(inp.files || []); inp.value = "";
    if (pliki.length) wczytajKarty(pliki);
  });

  // ---------- sprawdzanie i poprawianie danych gości ----------
  var POLA_SES = [
    ["nombre", "Imię (nombre)"], ["apellido1", "Nazwisko (apellido 1)"], ["apellido2", "Drugie nazwisko (apellido 2)"], ["fecha_nacimiento", "Data urodzenia", "date"],
    ["nacionalidad", "Narodowość", "KRAJE"], ["sexo", "Płeć", "PLEC"], ["tipo_documento", "Rodzaj dokumentu", "DOKUMENTY"], ["numero_documento", "Numer dokumentu"],
    ["soporte", "Numer soporte (DNI/NIE)"], ["telefono", "Telefon"], ["correo", "E-mail"], ["parentesco", "Pokrewieństwo z dzieckiem", "POKREWIENSTWO"],
    ["direccion", "Adres"], ["direccion2", "Adres dodatkowy"], ["pais", "Kraj zamieszkania", "KRAJE"], ["municipio", "Miejscowość"],
    ["codigo_municipio", "Kod gminy INE (tylko adres w Hiszpanii, 5 cyfr)"], ["codigo_postal", "Kod pocztowy"]
  ];
  var nrOkna = null;
  function oknoGosci(nr) {
    var r = rezWgNr[nr]; if (!r) return;
    nrOkna = nr;
    var os = (sesja.stan.goscie[nr] || []).slice(), n = Math.max(Number(r.liczba_osob) || 0, os.length, 1);
    var bl = SES.sprawdz(r, os, ustawSes(r));
    function bledyPola(i, p) { return bl.filter(function (b) { return b.osoba === i && b.pole === p; }); }
    var ogolne = bl.filter(function (b) { return b.osoba < 0; });
    var h = "<h3>Dane gości do SES · " + esc(nr) + "</h3>" +
      '<div class="szczegoly">' + esc(lokal(r).nazwa_robocza) + " · " + krotkaData(r.przyjazd) + "–" + krotkaData(r.wyjazd) + " · " + osobyRez(r) + "</div>" +
      (bl.length ? '<p class="bl">Do poprawy: ' + bl.length + "</p>" : '<p class="ok-ses">Wszystko się zgadza: rezerwacja gotowa do pliku SES.</p>') +
      ogolne.map(function (b) { return '<div class="bl">• ' + esc(b.tekst) + "</div>"; }).join("");
    for (var i = 0; i < n; i++) {
      var o = os[i] || {};
      h += "<fieldset><legend>Osoba " + (i + 1) + (o.nombre || o.apellido1 ? ": " + esc((o.nombre || "") + " " + (o.apellido1 || "")) : " (brak karty)") + "</legend><div class=\"dwa\">";
      POLA_SES.forEach(function (p) {
        var v = o[p[0]] || "", e = bledyPola(i, p[0]), pole;
        if (p[2] === "date") pole = '<input type="date" data-o="' + i + '" data-p="' + p[0] + '" value="' + esc(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "") + '">' + (/^\?/.test(v) ? '<span class="bl">na karcie: ' + esc(v.slice(1)) + "</span>" : "");
        else if (p[2]) {
          var lista = KartaPdf[p[2]], znany = lista.some(function (x) { return x[0] === v; });
          pole = '<select data-o="' + i + '" data-p="' + p[0] + '"><option value="">—</option>' +
            (v && !znany ? '<option value="' + esc(v) + '" selected>? ' + esc(v.replace(/^\?/, "")) + " (nierozpoznane)</option>" : "") +
            lista.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === v ? " selected" : "") + ">" + esc(x[1]) + "</option>"; }).join("") + "</select>";
        } else pole = '<input data-o="' + i + '" data-p="' + p[0] + '" value="' + esc(v) + '"' + (p[0] === "codigo_municipio" ? ' inputmode="numeric" maxlength="5"' : "") + ">";
        h += '<div class="' + (e.length ? "zle" : "") + '"><label>' + esc(p[1]) + pole + "</label>" + e.map(function (b) { return '<div class="bl">' + esc(b.tekst) + "</div>"; }).join("") + "</div>";
      });
      h += "</div></fieldset>";
    }
    h += '<div class="przyciski"><button type="button" data-ses-zamknij="1">Zamknij</button><button type="button" class="zapisz" data-ses-zapisz="1">Zapisz i sprawdź</button></div>' +
      (os.length ? '<button type="button" class="usun" data-ses-usun="1">Usuń dane gości tej rezerwacji z telefonu</button>' : "");
    okno(h);
  }
  async function zapiszGosci() {
    var nr = nrOkna, r = rezWgNr[nr]; if (!r) return;
    var os = (sesja.stan.goscie[nr] || []).slice();
    $("okno-ses").querySelectorAll("[data-o]").forEach(function (el) {
      var i = +el.getAttribute("data-o"), p = el.getAttribute("data-p"), v = el.value.trim();
      if (p === "numero_documento" || p === "soporte" || p === "codigo_postal") v = v.toUpperCase().replace(/\s/g, "");
      if (p === "telefono") v = v.replace(/[^\d+]/g, "");
      if (p === "correo") v = v.toLowerCase();
      if (p === "fecha_nacimiento" && !v && /^\?/.test((os[i] || {})[p] || "")) return;   // zostaw nierozpoznaną datę z karty
      os[i] = os[i] || {}; os[i][p] = v;
    });
    sesja.stan.goscie[nr] = os.map(function (o) { return o || {}; }).filter(function (o, i, a) { return i < (Number(r.liczba_osob) || a.length) || o.nombre || o.apellido1; });
    var ok = await zapisz();
    rysuj(); oknoGosci(nr);
    if (!ok) pokazKomunikat("Nie udało się zapisać w pamięci telefonu. Zrób kopię zapasową.", true);
  }

  // ---------- ustawienia SES ----------
  function oknoUstawien() {
    var u = sesja.stan.ses || {}, kody = u.kody || {};
    var h = "<h3>Ustawienia SES</h3>" +
      '<div class="szczegoly">Te wartości trafiają do pliku XML. Kody lokali nadał SES przy rejestracji apartamentów (código de establecimiento). Zapisują się zaszyfrowane w tym telefonie.</div>' +
      '<fieldset><legend>Dla wszystkich rezerwacji</legend><div class="dwa">' +
      '<label>Rodzaj płatności (tipoPago)<select data-u="tipoPago"><option value="">—</option>' +
      SES.TYPY_PLATNOSCI.map(function (t) { return '<option value="' + t[0] + '"' + (u.tipoPago === t[0] ? " selected" : "") + ">" + esc(t[0] + " · " + t[1]) + "</option>"; }).join("") + "</select></label>" +
      "<div></div>" +
      '<label>Godzina wejścia, gdy rezerwacja nie ma godziny przyjazdu<input type="time" data-u="godzWejscia" value="' + esc(u.godzWejscia || "") + '"></label>' +
      '<label>Godzina wyjścia<input type="time" data-u="godzWyjscia" value="' + esc(u.godzWyjscia || "") + '"></label>' +
      "</div></fieldset><fieldset><legend>Kody lokali z SES</legend>" +
      LOKALE.slice().sort(function (a, b) { return a.nazwa_robocza.localeCompare(b.nazwa_robocza, "es"); }).map(function (l) {
        return '<label>' + esc(l.nazwa_robocza) + '<input data-kod="' + esc(l.id_lokalu) + '" maxlength="10" value="' + esc(kody[l.id_lokalu] || "") + '"></label>';
      }).join("") + "</fieldset>" +
      '<div class="przyciski"><button type="button" data-ses-zamknij="1">Anuluj</button><button type="button" class="zapisz" data-ses-zapisz-ust="1">Zapisz</button></div>';
    okno(h);
  }
  async function zapiszUstawienia() {
    var u = Object.assign({}, sesja.stan.ses || {}), kody = Object.assign({}, u.kody || {}), o = $("okno-ses");
    o.querySelectorAll("[data-u]").forEach(function (el) { u[el.getAttribute("data-u")] = el.value.trim(); });
    o.querySelectorAll("[data-kod]").forEach(function (el) { var v = el.value.trim(); if (v) kody[el.getAttribute("data-kod")] = v; else delete kody[el.getAttribute("data-kod")]; });
    u.kody = kody; sesja.stan.ses = u;
    var ok = await zapisz();
    zamknijOkno(); rysuj();
    pokazKomunikat(ok ? "Ustawienia SES zapisane." : "Nie udało się zapisać w pamięci telefonu.", !ok);
  }

  // ---------- plik XML dla jednego apartamentu ----------
  async function plikSes(idL) {
    var lista = REZ.filter(function (r) { return r.id_lokalu === idL && !czyAnulowana(r) && r.ses === "do zgłoszenia" && r.wyjazd >= DZIS; });
    var gotowe = lista.filter(function (r) { return stanSes(r).gotowa; });
    if (!gotowe.length) return;
    var kod = ustawSes(gotowe[0]).kod;
    var tresc = SES.xml(kod, gotowe.map(function (r) { return { rez: r, osoby: sesja.stan.goscie[r.id_rezerwacji], ustaw: ustawSes(r) }; }));
    var t = new Date(), stempel = naTekst(t).replace(/-/g, "") + "-" + String(t.getHours()).padStart(2, "0") + String(t.getMinutes()).padStart(2, "0");
    var nazwa = "SES-" + kod.replace(/[^A-Za-z0-9-]/g, "") + "-" + stempel + ".xml";
    var pominiete = lista.length - gotowe.length;
    // claude.ai nie pozwala zapisać pliku .xml (lista dozwolonych rozszerzeń), więc tam zapisujemy .xml.txt
    var jakoTxt = !!pobieranie, zapisana = jakoTxt ? nazwa + ".txt" : nazwa;
    if (await zapiszPlik(zapisana, new Blob([tresc], { type: jakoTxt ? "text/plain" : "application/xml" })))
      pokazKomunikat("<b>Zapisano " + esc(zapisana) + "</b>: rezerwacji " + gotowe.length + " (" + gotowe.map(function (r) { return esc(r.id_rezerwacji); }).join(", ") + ")." +
        (pominiete ? "<br>Pominięte, bo wymagają poprawek: " + pominiete + "." : "") +
        (jakoTxt ? "<p><b>Uwaga:</b> claude.ai nie zapisuje plików XML. Przed wgraniem zmień nazwę pliku w Pobranych na <b>" + esc(nazwa) +
          "</b> (usuń końcówkę „.txt”). Na Twojej stronie na GitHub plik od razu będzie .xml.</p>" : "") +
        "<p>1. W SES.Hospedajes: alta masiva → Partes de viajeros → załącz ten plik.<br>2. Gdy SES przyjmie zgłoszenia, odhacz przy rezerwacjach <b>✓ zgłoszone</b>.<br>3. Usuń plik XML z telefonu (Pobrane): są w nim dane gości.</p>", false, true);
  }

  document.addEventListener("click", async function (e) {
    var b;
    if (!sesja) return;
    if ((b = e.target.closest("[data-ses-sprawdz]"))) { oknoGosci(b.getAttribute("data-ses-sprawdz")); return; }
    if ((b = e.target.closest("[data-ses-ustawienia]"))) { oknoUstawien(); return; }
    if ((b = e.target.closest("[data-ses-plik]"))) { plikSes(b.getAttribute("data-ses-plik")); return; }
    if ((b = e.target.closest("[data-ses-zamknij]"))) { zamknijOkno(); return; }
    if ((b = e.target.closest("[data-ses-zapisz]"))) { zapiszGosci(); return; }
    if ((b = e.target.closest("[data-ses-zapisz-ust]"))) { zapiszUstawienia(); return; }
    if ((b = e.target.closest("[data-ses-usun]"))) {
      if (!confirm("Usunąć dane gości tej rezerwacji z telefonu? Tego nie da się cofnąć (chyba że wczytasz kartę jeszcze raz).")) return;
      delete sesja.stan.goscie[nrOkna]; await zapisz(); zamknijOkno(); rysuj(); pokazKomunikat("Usunięto dane gości rezerwacji " + nrOkna + ".");
    }
  });

  // ---------- import wydruku z Bookinga ----------
  $("plik-booking").addEventListener("change", async function () {
    var f = this.files && this.files[0]; this.value = "";
    if (!f || !sesja || sesja.demo) return;
    pokazKomunikat("Czytam plik…");
    var w;
    try { w = await ImportBooking.czytaj(await f.arrayBuffer(), f.name, LOKALE.map(function (l) { return l.id_lokalu; })); }
    catch (x) {
      var opis = "plik: " + (((f.name || "").match(/\.([A-Za-z0-9]{1,6})$/) || ["", "brak"])[1]) + ", " + Math.round(f.size / 1024) + " KB, typ: " + (f.type || "?") + ", błąd: " + String(x && x.name || x).slice(0, 60);
      pokazKomunikat("<b>Nie udało się odczytać pliku. Dane NIE zostały zmienione.</b><p>Opis (bez danych gości):</p><pre>" + esc(opis) + "</pre>", true, true);
      return;
    }
    var diag = '<details' + (w.ok ? "" : " open") + '><summary>Opis układu pliku (bez danych gości)</summary><div class="akcje"><button id="kop-diag">Kopiuj opis</button></div><pre id="diag">' + esc(w.diagnostyka) + "</pre></details>";
    if (!w.ok) {
      pokazKomunikat("<b>" + esc(w.komunikat) + "</b>" + (w.ostrzezenia.length ? "<br>" + w.ostrzezenia.map(esc).join("<br>") : "") +
        "<p>Możesz skopiować opis układu i wkleić go Claude. Nie wysyłaj zrzutów ekranu z danymi gości.</p>" + diag, true, true);
    } else {
      var bylo = {}; sesja.stan.rezerwacje.forEach(function (r) { bylo[r.id_rezerwacji] = r; });
      var nowe = 0, zmienione = 0;
      w.rezerwacje.forEach(function (r) {
        var s = bylo[r.id_rezerwacji];
        if (!s) nowe++; else if (JSON.stringify(s) !== JSON.stringify(r)) zmienione++;
        bylo[r.id_rezerwacji] = r;
      });
      sesja.stan.rezerwacje = Object.keys(bylo).map(function (k) { return bylo[k]; });
      var teraz = new Date();
      sesja.stan.import = { czas: String(teraz.getDate()).padStart(2, "0") + "." + String(teraz.getMonth() + 1).padStart(2, "0") + "." + teraz.getFullYear() + " " + String(teraz.getHours()).padStart(2, "0") + ":" + String(teraz.getMinutes()).padStart(2, "0"), liczba: w.rezerwacje.length };
      var ok = await zapisz();
      rysuj();
      var p = w.problemy, uw = [];
      if (p.bezDat) uw.push("bez dat: " + p.bezDat); if (p.bezOsob) uw.push("bez liczby gości: " + p.bezOsob);
      if (p.bezGoscia) uw.push("bez nazwiska: " + p.bezGoscia); if (p.bezNumeru) uw.push("bez numeru: " + p.bezNumeru);
      if (p.spozaListy) uw.push("apartament spoza listy: " + p.spozaListy);
      pokazKomunikat("<b>" + esc(w.komunikat) + "</b><br>Nowe: " + nowe + ", zmienione: " + zmienione + ", razem w telefonie: " + sesja.stan.rezerwacje.length +
        (uw.length ? '<br><span style="color:var(--pomaranczowy)">Do sprawdzenia: ' + esc(uw.join(", ")) + "</span>" : "") +
        (w.ostrzezenia.length ? "<br>" + w.ostrzezenia.map(esc).join("<br>") : "") +
        (ok ? "" : '<br><b style="color:var(--czerwony)">Nie udało się zapisać w pamięci telefonu. Zrób kopię zapasową.</b>') +
        "<p><b>Teraz usuń plik z Bookinga z telefonu</b> (Pliki → Pobrane → przytrzymaj plik → Usuń). Rezerwacje są już zaszyfrowane w dashboardzie.</p>" + diag, false, true);
    }
    var kd = $("kop-diag"); if (kd) kd.onclick = function () { kopiuj(w.diagnostyka, kd); };
  });

  // ---------- kopia zapasowa ----------
  $("p-kopia").addEventListener("click", async function () {
    if (!sesja || sesja.demo) return;
    ostatniSejf = await zaszyfruj(sesja);
    lsZapisz(ostatniSejf);
    var d = naTekst(new Date());
    if (await zapiszPlik("PB-kopia-" + d + ".json", new Blob([ostatniSejf], { type: "application/json" })))
      pokazKomunikat("Kopia zapisana. Plik jest zaszyfrowany Twoim hasłem: bez hasła nikt go nie odczyta. Przywracasz go na ekranie blokady.");
  });

  pokazBlokade();
})();
