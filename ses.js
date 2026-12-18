// SES.HOSPEDAJES: odczyt odesłanej karty gościa (v2), sprawdzenie danych i plik XML do „alta masiva”.
// Wszystko dzieje się w przeglądarce telefonu. Nic nie jest wysyłane: plik XML wgrywa do SES Tomasz.
// Format: ses/format-pliku-ses.md (instrukcja SES v1.1.0 + plantilla z SES; plantilla ma pierwszeństwo).
// Wymaga: import-booking.js (czytnik PDF: ImportBooking.obiektyPdf) i karta-pdf-v2.js (listy kodów).

var SES = (function () {
  "use strict";

  // ---------------- mini-czytnik wartości PDF ----------------
  function czytajWartosc(s, i) {
    function biale() { while (i < s.length) { var c = s.charAt(i); if (c === "%") { while (i < s.length && s.charAt(i) !== "\n" && s.charAt(i) !== "\r") i++; } else if (" \t\r\n\f\0".indexOf(c) >= 0) i++; else break; } }
    function jeden() {
      biale();
      var c = s.charAt(i);
      if (s.substr(i, 2) === "<<") {
        i += 2; var o = {};
        for (;;) { biale(); if (i >= s.length) return o; if (s.substr(i, 2) === ">>") { i += 2; return o; }
          var k = jeden(); var v = jeden(); if (k && k.nazwa !== undefined) o[k.nazwa] = v; }
      }
      if (c === "[") { i++; var a = []; for (;;) { biale(); if (i >= s.length || s.charAt(i) === "]") { i++; return a; } a.push(jeden()); } }
      if (c === "(") {
        i++; var b = [], gl = 1;
        while (i < s.length) {
          var z = s.charAt(i++);
          if (z === "\\") {
            var n = s.charAt(i++);
            var mapa = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 };
            if (mapa[n] !== undefined) b.push(mapa[n]);
            else if (n >= "0" && n <= "7") { var okt = n; while (okt.length < 3 && s.charAt(i) >= "0" && s.charAt(i) <= "7") okt += s.charAt(i++); b.push(parseInt(okt, 8) & 255); }
            else if (n === "\r") { if (s.charAt(i) === "\n") i++; }
            else if (n !== "\n") b.push(n.charCodeAt(0) & 255);
          } else if (z === "(") { gl++; b.push(40); }
          else if (z === ")") { if (--gl === 0) break; b.push(41); }
          else b.push(z.charCodeAt(0) & 255);
        }
        return { tekst: dekoduj(b) };
      }
      if (c === "<") {
        var e = s.indexOf(">", i), hex = s.substring(i + 1, e < 0 ? s.length : e).replace(/[^0-9A-Fa-f]/g, ""); i = e < 0 ? s.length : e + 1;
        if (hex.length % 2) hex += "0";
        var h = []; for (var j = 0; j < hex.length; j += 2) h.push(parseInt(hex.substr(j, 2), 16));
        return { tekst: dekoduj(h) };
      }
      if (c === "/") { var m = /^\/([^\s\/<>\[\]()%{}]*)/.exec(s.substr(i, 200)); i += m[0].length; return { nazwa: m[1].replace(/#([0-9A-Fa-f]{2})/g, function (x, y) { return String.fromCharCode(parseInt(y, 16)); }) }; }
      var r = /^(\d+)\s+(\d+)\s+R(?![A-Za-z])/.exec(s.substr(i, 40));
      if (r) { i += r[0].length; return { ref: parseInt(r[1], 10) }; }
      var t = /^[^\s\/<>\[\]()%]+/.exec(s.substr(i, 100));
      if (!t) { i++; return null; }
      i += t[0].length;
      if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t[0])) return Number(t[0]);
      return t[0] === "true" ? true : t[0] === "false" ? false : null;
    }
    var w = jeden();
    return w;
  }
  function dekoduj(b) {
    if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) { var u = ""; for (var i = 2; i + 1 < b.length; i += 2) u += String.fromCharCode((b[i] << 8) | b[i + 1]); return u; }
    if (b.length >= 3 && b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) { try { return new TextDecoder("utf-8").decode(new Uint8Array(b.slice(3))); } catch (e) {} }
    var PDFDOC = { 0x80: "•", 0x84: "—", 0x85: "–", 0x8D: "“", 0x8E: "”", 0x8F: "‘", 0x90: "’", 0x91: "‚", 0x92: "™", 0x95: "Œ", 0x96: "Š", 0x97: "Ÿ", 0x98: "Ž", 0x99: "ı", 0x9A: "ł", 0x9B: "œ", 0x9C: "š", 0x9D: "ž", 0xA0: "€", 0x87: "ƒ", 0x8A: "−", 0x93: "ﬁ", 0x94: "ﬂ", 0x9E: "Ł" };
    return b.map(function (x) { return PDFDOC[x] || String.fromCharCode(x); }).join("");
  }
  function slownikObiektu(o) {
    if (!o) return null;
    var d = o.dict;
    if (o.strm != null && !/\/Length/.test(d)) d = d + "stream" + o.strm;   // słowo "stream" w wartości pola rozcięło słownik
    var i = d.indexOf("<<"); if (i < 0) return null;
    var w = czytajWartosc(d, i);
    return w && typeof w === "object" && !Array.isArray(w) && w.tekst === undefined ? w : null;
  }

  // ---------------- odczyt pól formularza ----------------
  async function polaFormularza(dane) {
    var obj = await ImportBooking.obiektyPdf(dane);
    var cache = new Map();
    function d(nr) { if (!cache.has(nr)) cache.set(nr, slownikObiektu(obj.get(nr))); return cache.get(nr); }
    function rozwin(v) { var n = 0; while (v && v.ref !== undefined && n++ < 5) v = (function (o) { if (!o) return null; var s = o.dict.trim(); return czytajWartosc(s, 0); })(obj.get(v.ref)); return v; }
    var pola = {}, jestFormularz = false, info = "";
    obj.forEach(function (o, nr) {
      if (!/\/T\s*[(<]/.test(o.dict) && !/\/AcroForm/.test(o.dict)) return;
      var s = d(nr); if (!s) return;
      if (s.AcroForm) jestFormularz = true;
      if (!s.T || s.T.tekst === undefined) return;
      var nazwa = s.T.tekst, p = s, krok = 0;
      while (p && p.Parent && p.Parent.ref !== undefined && krok++ < 10) { p = d(p.Parent.ref); if (p && p.T && p.T.tekst !== undefined) nazwa = p.T.tekst + "." + nazwa; }
      var v = rozwin(s.V);
      if (Array.isArray(v)) v = v[0];
      var tekst = v && v.tekst !== undefined ? v.tekst : (v && v.nazwa !== undefined ? v.nazwa : "");
      if (!(nazwa in pola) || tekst) pola[nazwa] = tekst;
    });
    obj.forEach(function (o) { var m = /\/Subject\s*\(PB-SES reserva ([^)]{1,60})\)/.exec(o.dict); if (m) info = m[1]; });
    return { pola: pola, jestFormularz: jestFormularz || Object.keys(pola).length > 0, info: info };
  }

  // ---------------- normalizacja wartości ----------------
  function czysc(t) { return String(t == null ? "" : t).replace(/\s+/g, " ").trim(); }
  function kodZListy(t, lista) {
    t = czysc(t); if (!t) return "";
    var g = t.toUpperCase();
    for (var i = 0; i < lista.length; i++) if (lista[i][0] === g) return lista[i][0];
    for (i = 0; i < lista.length; i++) if (lista[i][1].toUpperCase() === g) return lista[i][0];
    var m = /\(([A-Z]{2,5})\)\s*$/.exec(g);
    if (m) for (i = 0; i < lista.length; i++) if (lista[i][0] === m[1]) return lista[i][0];
    for (i = 0; i < lista.length; i++) if (lista[i][1].toUpperCase().split(" (")[0] === g) return lista[i][0];
    return "?" + t;   // nierozpoznane: do poprawki
  }
  function data(t) {
    t = czysc(t); var m;
    if ((m = /^(\d{1,2})[\/.\-\s](\d{1,2})[\/.\-\s](\d{4})$/.exec(t))) return m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
    if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t))) return t;
    return t ? "?" + t : "";
  }
  function poprawnaData(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); if (!m) return false;
    var dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return dt.getUTCFullYear() === +m[1] && dt.getUTCMonth() === +m[2] - 1 && dt.getUTCDate() === +m[3];
  }
  function wiek(urodz, dzien) {
    var a = urodz.split("-").map(Number), b = dzien.split("-").map(Number);
    var w = b[0] - a[0]; if (b[1] < a[1] || (b[1] === a[1] && b[2] < a[2])) w--; return w;
  }

  // ---------------- karta gościa → osoby ----------------
  var KLUCZE = ["nombre", "apellido1", "apellido2", "fecha_nacimiento", "nacionalidad", "sexo", "tipo_documento", "numero_documento",
    "soporte", "telefono", "correo", "parentesco", "direccion", "direccion2", "pais", "municipio", "codigo_postal", "fecha_firma", "firma"];
  async function czytajKarte(dane, nazwaPliku) {
    var f;
    try { f = await polaFormularza(dane); }
    catch (e) { return { ok: false, komunikat: "Nie udało się odczytać pliku (" + (e && e.name || "błąd") + ")." }; }
    var nr = czysc(f.pola.reserva) || czysc(f.info);
    if (!nr) { var m = /Parte-de-viajeros-([A-Za-z0-9-]+)/.exec(nazwaPliku || ""); if (m) nr = m[1]; }
    var osoby = [];
    Object.keys(f.pola).forEach(function (n) {
      var m = /^v(\d{1,2})_([a-z0-9_]+)$/.exec(n.split(".").pop()); if (!m) return;
      var i = +m[1] - 1; if (KLUCZE.indexOf(m[2]) < 0) return;
      osoby[i] = osoby[i] || {};
      osoby[i][m[2]] = czysc(f.pola[n]);
    });
    osoby = Array.from(osoby, function (o) { return o || {}; });
    if (!f.jestFormularz || !osoby.length) {
      return { ok: false, nr: nr, komunikat: "W pliku nie ma pól karty PB. Albo to inna karta (stara wersja v1 albo nie nasza), albo aplikacja gościa „spłaszczyła” formularz przy zapisie. Poproś gościa o ponowne wypełnienie w innej aplikacji." };
    }
    var wypelnione = osoby.filter(function (o) { return o.nombre || o.apellido1 || o.numero_documento; }).length;
    if (!wypelnione) return { ok: false, nr: nr, komunikat: "Karta jest pusta: gość jej nie wypełnił albo aplikacja nie zapisała wpisanych danych." };
    var K = KartaPdf;
    osoby = osoby.map(function (o) {
      return {
        nombre: o.nombre || "", apellido1: o.apellido1 || "", apellido2: o.apellido2 || "",
        fecha_nacimiento: data(o.fecha_nacimiento), nacionalidad: kodZListy(o.nacionalidad, K.KRAJE),
        sexo: kodZListy(o.sexo, K.PLEC), tipo_documento: kodZListy(o.tipo_documento, K.DOKUMENTY),
        numero_documento: (o.numero_documento || "").toUpperCase().replace(/[\s.-]/g, ""), soporte: (o.soporte || "").toUpperCase().replace(/\s/g, ""),
        telefono: (o.telefono || "").replace(/[^\d+]/g, ""), correo: (o.correo || "").toLowerCase(), parentesco: kodZListy(o.parentesco, K.POKREWIENSTWO),
        direccion: o.direccion || "", direccion2: o.direccion2 || "", pais: kodZListy(o.pais, K.KRAJE),
        municipio: o.municipio || "", codigo_municipio: "", codigo_postal: (o.codigo_postal || "").toUpperCase(),
        fecha_firma: o.fecha_firma || "", firma: o.firma || ""
      };
    });
    return { ok: true, nr: nr, osoby: osoby, wypelnione: wypelnione };
  }

  // ---------------- sprawdzenie według reguł SES ----------------
  var LITERY_NIF = "TRWAGMYFPDXBNJZSQVHLCKE";
  function poprawnyNif(t) { var m = /^(\d{8})([A-Z])$/.exec(t); return !!m && LITERY_NIF.charAt(+m[1] % 23) === m[2]; }
  function poprawnyNie(t) { var m = /^([XYZ])(\d{7})([A-Z])$/.exec(t); if (!m) return false; var n = +("XYZ".indexOf(m[1]) + m[2]); return LITERY_NIF.charAt(n % 23) === m[3]; }
  function poprawnyMail(t) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t); }
  var TYPY_PLATNOSCI = [["PLATF", "Plataforma de pago (np. Booking)"], ["TARJT", "Tarjeta (karta)"], ["TRANS", "Transferencia (przelew)"], ["EFECT", "Efectivo (gotówka)"],
    ["DESTI", "Pago en destino (na miejscu)"], ["MOVIL", "Pago por móvil"], ["TREG", "Tarjeta regalo"], ["OTRO", "Otro"]];

  // ustaw = { kod: kod lokalu, tipoPago, godzWejscia, godzWyjscia }; rez = rezerwacja z dashboardu
  function sprawdz(rez, osoby, ustaw) {
    var bledy = [];   // { osoba (0..n-1 albo -1), pole, tekst }
    function b(i, pole, tekst) { bledy.push({ osoba: i, pole: pole, tekst: tekst }); }
    var n = Number(rez.liczba_osob) || 0;
    osoby = osoby || [];
    if (!ustaw.kod) b(-1, "kod", "brak kodu lokalu z SES (Ustawienia SES)");
    else if (ustaw.kod.length > 10) b(-1, "kod", "kod lokalu dłuższy niż 10 znaków");
    if (!poprawnaData(rez.data_rezerwacji)) b(-1, "data_rezerwacji", "brak daty rezerwacji (data umowy)");
    if (!poprawnaData(rez.przyjazd) || !poprawnaData(rez.wyjazd)) b(-1, "daty", "brak dat pobytu");
    if (!/^\d{2}:\d{2}$/.test(ustaw.godzWejscia || "")) b(-1, "godz", "brak godziny wejścia (rezerwacja albo Ustawienia SES)");
    if (!/^\d{2}:\d{2}$/.test(ustaw.godzWyjscia || "")) b(-1, "godz", "brak godziny wyjścia (Ustawienia SES)");
    if (!ustaw.tipoPago) b(-1, "tipoPago", "brak rodzaju płatności (Ustawienia SES)");
    if (osoby.length < n) b(-1, "osoby", "kart osób: " + osoby.length + " z " + n + " (SES wymaga wszystkich osób z rezerwacji)");
    if (n && osoby.length > n) b(-1, "osoby", "osób na kartach: " + osoby.length + ", w rezerwacji: " + n + " (popraw liczbę osób w rezerwacji albo usuń nadmiarową osobę)");
    var maloletni = false, pokrewienstwo = false;
    osoby.forEach(function (o, i) {
      function dl(pole, max, nazwa) { if ((o[pole] || "").length > max) b(i, pole, nazwa + ": najwyżej " + max + " znaków"); }
      if (!o.nombre) b(i, "nombre", "brak imienia"); dl("nombre", 50, "imię");
      if (!o.apellido1) b(i, "apellido1", "brak nazwiska"); dl("apellido1", 50, "nazwisko"); dl("apellido2", 50, "drugie nazwisko");
      var dorosly = true;
      if (!poprawnaData(o.fecha_nacimiento)) b(i, "fecha_nacimiento", o.fecha_nacimiento ? "zła data urodzenia (" + o.fecha_nacimiento.replace(/^\?/, "") + ")" : "brak daty urodzenia");
      else if (o.fecha_nacimiento > (rez.przyjazd || "9999")) b(i, "fecha_nacimiento", "data urodzenia po dniu przyjazdu");
      else if (poprawnaData(rez.przyjazd)) { dorosly = wiek(o.fecha_nacimiento, rez.przyjazd) >= 18; if (!dorosly) maloletni = true; }
      if (/^\?/.test(o.nacionalidad)) b(i, "nacionalidad", "nierozpoznana narodowość: " + o.nacionalidad.slice(1));
      if (/^\?/.test(o.sexo)) b(i, "sexo", "nierozpoznana płeć: " + o.sexo.slice(1));
      if (/^\?/.test(o.tipo_documento)) b(i, "tipo_documento", "nierozpoznany rodzaj dokumentu: " + o.tipo_documento.slice(1));
      if (dorosly && !o.tipo_documento) b(i, "tipo_documento", "brak rodzaju dokumentu (osoba pełnoletnia)");
      if (dorosly && !o.numero_documento) b(i, "numero_documento", "brak numeru dokumentu (osoba pełnoletnia)");
      dl("numero_documento", 15, "numer dokumentu");
      if (o.numero_documento && o.tipo_documento === "NIF" && !poprawnyNif(o.numero_documento)) b(i, "numero_documento", "numer DNI/NIF ma zły format albo literę kontrolną");
      if (o.numero_documento && o.tipo_documento === "NIE" && !poprawnyNie(o.numero_documento)) b(i, "numero_documento", "numer NIE ma zły format albo literę kontrolną");
      if (o.tipo_documento === "NIF" && !o.apellido2) b(i, "apellido2", "przy DNI/NIF drugie nazwisko jest obowiązkowe");
      if ((o.tipo_documento === "NIF" || o.tipo_documento === "NIE") && !o.soporte) b(i, "soporte", "przy DNI/NIE numer soporte jest obowiązkowy");
      dl("soporte", 9, "numer soporte");
      if (!o.direccion) b(i, "direccion", "brak adresu"); dl("direccion", 100, "adres"); dl("direccion2", 100, "adres dodatkowy");
      if (!o.pais) b(i, "pais", "brak kraju zamieszkania"); else if (/^\?/.test(o.pais)) b(i, "pais", "nierozpoznany kraj: " + o.pais.slice(1));
      if (o.pais === "ESP") { if (!/^\d{5}$/.test(o.codigo_municipio || "")) b(i, "codigo_municipio", "adres w Hiszpanii: potrzebny 5-cyfrowy kod gminy INE"); }
      else if (!o.municipio) b(i, "municipio", "brak miejscowości");
      dl("municipio", 100, "miejscowość");
      if (!o.codigo_postal) b(i, "codigo_postal", "brak kodu pocztowego"); dl("codigo_postal", 20, "kod pocztowy");
      if (!o.telefono && !o.correo) b(i, "telefono", "potrzebny telefon albo e-mail");
      dl("telefono", 20, "telefon");
      if (o.correo && !poprawnyMail(o.correo)) b(i, "correo", "zły adres e-mail"); dl("correo", 50, "e-mail");
      if (/^\?/.test(o.parentesco)) b(i, "parentesco", "nierozpoznane pokrewieństwo: " + o.parentesco.slice(1));
      else if (o.parentesco && dorosly) pokrewienstwo = true;
    });
    if (maloletni && !pokrewienstwo) b(-1, "parentesco", "jest osoba niepełnoletnia: co najmniej jeden dorosły musi mieć pokrewieństwo");
    return bledy;
  }

  // ---------------- XML ----------------
  function strefa(iso, godz) {
    try {
      var dt = new Date(iso + "T" + (godz || "12:00") + ":00Z");
      var cz = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Madrid", timeZoneName: "longOffset" }).formatToParts(dt)
        .filter(function (p) { return p.type === "timeZoneName"; })[0].value.replace("GMT", "");
      if (/^[+-]\d{2}:\d{2}$/.test(cz)) return cz;
    } catch (e) {}
    // zapas: czas letni UE od ostatniej niedzieli marca do ostatniej niedzieli października
    var r = +iso.slice(0, 4);
    function ostNiedz(m) { var x = new Date(Date.UTC(r, m + 1, 0)); x.setUTCDate(x.getUTCDate() - x.getUTCDay()); return x.toISOString().slice(0, 10); }
    return iso >= ostNiedz(2) && iso < ostNiedz(9) ? "+02:00" : "+01:00";
  }
  function x(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;"); }
  function el(nazwa, wartosc, wciecie) { return wartosc === "" || wartosc == null ? "" : wciecie + "<" + nazwa + ">" + x(wartosc) + "</" + nazwa + ">\n"; }

  // pozycje = [{ rez, osoby, ustaw }] (wszystkie z jednego lokalu, ten sam ustaw.kod)
  function xml(kod, pozycje) {
    var s = '<?xml version="1.0" encoding="UTF-8"?>\n<ns2:peticion xmlns:ns2="http://www.neg.hospedajes.mir.es/altaParteHospedaje">\n  <solicitud>\n';
    s += el("codigoEstablecimiento", kod, "    ");
    pozycje.forEach(function (p) {
      var r = p.rez, u = p.ustaw;
      s += "    <comunicacion>\n      <contrato>\n";
      s += el("referencia", r.id_rezerwacji, "        ");
      s += el("fechaContrato", r.data_rezerwacji + strefa(r.data_rezerwacji), "        ");
      s += el("fechaEntrada", r.przyjazd + "T" + u.godzWejscia + ":00.000" + strefa(r.przyjazd, u.godzWejscia), "        ");
      s += el("fechaSalida", r.wyjazd + "T" + u.godzWyjscia + ":00.000" + strefa(r.wyjazd, u.godzWyjscia), "        ");
      s += el("numPersonas", p.osoby.length, "        ");
      s += "        <pago>\n" + el("tipoPago", u.tipoPago, "          ") + "        </pago>\n      </contrato>\n";
      p.osoby.forEach(function (o) {
        var w = "        ";
        s += "      <persona>\n" + el("rol", "VI", w) + el("nombre", o.nombre, w) + el("apellido1", o.apellido1, w) + el("apellido2", o.apellido2, w) +
          el("tipoDocumento", o.tipo_documento, w) + el("numeroDocumento", o.numero_documento, w) + el("soporteDocumento", o.soporte, w) +
          el("fechaNacimiento", o.fecha_nacimiento + strefa(o.fecha_nacimiento), w) + el("nacionalidad", o.nacionalidad, w) + el("sexo", o.sexo, w) +
          w + "<direccion>\n" + el("direccion", o.direccion, w + "  ") + el("direccionComplementaria", o.direccion2, w + "  ") +
          (o.pais === "ESP" ? el("codigoMunicipio", o.codigo_municipio, w + "  ") : el("nombreMunicipio", o.municipio, w + "  ")) +
          el("codigoPostal", o.codigo_postal, w + "  ") + el("pais", o.pais, w + "  ") + w + "</direccion>\n" +
          el("telefono", o.telefono, w) + el("correo", o.correo, w) + el("parentesco", o.parentesco, w) + "      </persona>\n";
      });
      s += "    </comunicacion>\n";
    });
    return s + "  </solicitud>\n</ns2:peticion>\n";
  }

  return { czytajKarte: czytajKarte, sprawdz: sprawdz, xml: xml, strefa: strefa, TYPY_PLATNOSCI: TYPY_PLATNOSCI, KLUCZE: KLUCZE,
    _poprawnyNif: poprawnyNif, _poprawnyNie: poprawnyNie, _polaFormularza: polaFormularza };
})();
