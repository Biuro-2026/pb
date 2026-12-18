// KARTA REJESTRACYJNA v2: PDF DO WYPEŁNIENIA, POD PLIK SES.HOSPEDAJES
// Następca karta-pdf.js (v1 zostaje bez zmian). Pola zgodne z ses/format-pliku-ses.md:
//  - kraj, rodzaj dokumentu, płeć i pokrewieństwo to listy wyboru; wartość pola = kod SES
//    (ISO 3166-1 alfa-3, NIF/NIE/PAS/OTRO, H/M/O, AB…OT), więc później nie trzeba niczego zgadywać;
//  - bez pola Provincia (SES go nie ma); telefon LUB e-mail; dokument nieobowiązkowy u dzieci;
//  - ukryte pole "reserva" z numerem rezerwacji (do dopasowania odesłanej karty).
// Tworzy PDF w przeglądarce, bez bibliotek i bez internetu. Nic nie wysyła.
// Użycie: KartaPdf.zbuduj({ nr, obiekt, termin, liczba, sklad, osoby: [{ dziecko, wiek }], maDzieci })
//         (pola i adres są wbudowane: KartaPdf.POLA, KartaPdf.ADRES)

var KartaPdf = (function () {
  var W = 595.28, H = 841.89, M = 40, SZER = W - 2 * M;

  // ---- listy kodów (źródło: Instrucciones alta masiva v1.1.0, rozdz. 8, i plantilla SES) ----
  var DOKUMENTY = [["PAS", "Pasaporte / Passport"], ["NIF", "DNI español / Spanish DNI"],
    ["NIE", "NIE / TIE (España / Spain)"], ["OTRO", "Otro / Other (e.g. EU ID card)"]];
  var PLEC = [["H", "Hombre / Male"], ["M", "Mujer / Female"], ["O", "Otro / Other"]];
  var POKREWIENSTWO = [["PM", "Padre o madre / Parent"], ["AB", "Abuelo/a / Grandparent"], ["HR", "Hermano/a / Sibling"],
    ["TI", "Tío/a / Uncle or aunt"], ["TU", "Tutor/a / Legal guardian"], ["BA", "Bisabuelo/a / Great-grandparent"],
    ["CD", "Cuñado/a / Brother- or sister-in-law"], ["SG", "Suegro/a / Parent-in-law"], ["OT", "Otro / Other"]];
  // ISO 3166-1 alfa-3 (nazwy angielskie). Najczęstsze kraje gości na początku listy.
  var KRAJE_TXT =
    "ESP Spain|GBR United Kingdom|POL Poland|DEU Germany|FRA France|NLD Netherlands|BEL Belgium|IRL Ireland|ITA Italy|" +
    "SWE Sweden|NOR Norway|DNK Denmark|FIN Finland|CHE Switzerland|AUT Austria|PRT Portugal|CZE Czechia|UKR Ukraine|USA United States|" +
    "AFG Afghanistan|ALA Aland Islands|ALB Albania|DZA Algeria|ASM American Samoa|AND Andorra|AGO Angola|AIA Anguilla|ATA Antarctica|" +
    "ATG Antigua and Barbuda|ARG Argentina|ARM Armenia|ABW Aruba|AUS Australia|AZE Azerbaijan|BHS Bahamas|BHR Bahrain|BGD Bangladesh|" +
    "BRB Barbados|BLR Belarus|BLZ Belize|BEN Benin|BMU Bermuda|BTN Bhutan|BOL Bolivia|BES Bonaire, Sint Eustatius and Saba|" +
    "BIH Bosnia and Herzegovina|BWA Botswana|BVT Bouvet Island|BRA Brazil|IOT British Indian Ocean Territory|BRN Brunei|BGR Bulgaria|" +
    "BFA Burkina Faso|BDI Burundi|CPV Cabo Verde|KHM Cambodia|CMR Cameroon|CAN Canada|CYM Cayman Islands|CAF Central African Republic|" +
    "TCD Chad|CHL Chile|CHN China|CXR Christmas Island|CCK Cocos (Keeling) Islands|COL Colombia|COM Comoros|COG Congo|" +
    "COD Congo (Democratic Republic)|COK Cook Islands|CRI Costa Rica|CIV Cote d'Ivoire|HRV Croatia|CUB Cuba|CUW Curacao|CYP Cyprus|" +
    "DJI Djibouti|DMA Dominica|DOM Dominican Republic|ECU Ecuador|EGY Egypt|SLV El Salvador|GNQ Equatorial Guinea|ERI Eritrea|" +
    "EST Estonia|SWZ Eswatini|ETH Ethiopia|FLK Falkland Islands|FRO Faroe Islands|FJI Fiji|GUF French Guiana|PYF French Polynesia|" +
    "ATF French Southern Territories|GAB Gabon|GMB Gambia|GEO Georgia|GHA Ghana|GIB Gibraltar|GRC Greece|GRL Greenland|GRD Grenada|" +
    "GLP Guadeloupe|GUM Guam|GTM Guatemala|GGY Guernsey|GIN Guinea|GNB Guinea-Bissau|GUY Guyana|HTI Haiti|HMD Heard and McDonald Islands|" +
    "VAT Holy See (Vatican)|HND Honduras|HKG Hong Kong|HUN Hungary|ISL Iceland|IND India|IDN Indonesia|IRN Iran|IRQ Iraq|IMN Isle of Man|" +
    "ISR Israel|JAM Jamaica|JPN Japan|JEY Jersey|JOR Jordan|KAZ Kazakhstan|KEN Kenya|KIR Kiribati|PRK Korea (North)|KOR Korea (South)|" +
    "KWT Kuwait|KGZ Kyrgyzstan|LAO Laos|LVA Latvia|LBN Lebanon|LSO Lesotho|LBR Liberia|LBY Libya|LIE Liechtenstein|LTU Lithuania|" +
    "LUX Luxembourg|MAC Macao|MDG Madagascar|MWI Malawi|MYS Malaysia|MDV Maldives|MLI Mali|MLT Malta|MHL Marshall Islands|MTQ Martinique|" +
    "MRT Mauritania|MUS Mauritius|MYT Mayotte|MEX Mexico|FSM Micronesia|MDA Moldova|MCO Monaco|MNG Mongolia|MNE Montenegro|MSR Montserrat|" +
    "MAR Morocco|MOZ Mozambique|MMR Myanmar|NAM Namibia|NRU Nauru|NPL Nepal|NCL New Caledonia|NZL New Zealand|NIC Nicaragua|NER Niger|" +
    "NGA Nigeria|NIU Niue|NFK Norfolk Island|MKD North Macedonia|MNP Northern Mariana Islands|OMN Oman|PAK Pakistan|PLW Palau|" +
    "PSE Palestine|PAN Panama|PNG Papua New Guinea|PRY Paraguay|PER Peru|PHL Philippines|PCN Pitcairn|PRI Puerto Rico|QAT Qatar|" +
    "REU Reunion|ROU Romania|RUS Russia|RWA Rwanda|BLM Saint Barthelemy|SHN Saint Helena|KNA Saint Kitts and Nevis|LCA Saint Lucia|" +
    "MAF Saint Martin (French part)|SPM Saint Pierre and Miquelon|VCT Saint Vincent and the Grenadines|WSM Samoa|SMR San Marino|" +
    "STP Sao Tome and Principe|SAU Saudi Arabia|SEN Senegal|SRB Serbia|SYC Seychelles|SLE Sierra Leone|SGP Singapore|" +
    "SXM Sint Maarten (Dutch part)|SVK Slovakia|SVN Slovenia|SLB Solomon Islands|SOM Somalia|ZAF South Africa|" +
    "SGS South Georgia and South Sandwich Islands|SSD South Sudan|LKA Sri Lanka|SDN Sudan|SUR Suriname|SJM Svalbard and Jan Mayen|" +
    "SYR Syria|TWN Taiwan|TJK Tajikistan|TZA Tanzania|THA Thailand|TLS Timor-Leste|TGO Togo|TKL Tokelau|TON Tonga|" +
    "TTO Trinidad and Tobago|TUN Tunisia|TUR Turkiye|TKM Turkmenistan|TCA Turks and Caicos Islands|TUV Tuvalu|UGA Uganda|" +
    "ARE United Arab Emirates|UMI United States Minor Outlying Islands|URY Uruguay|UZB Uzbekistan|VUT Vanuatu|VEN Venezuela|VNM Viet Nam|" +
    "VGB Virgin Islands (British)|VIR Virgin Islands (U.S.)|WLF Wallis and Futuna|ESH Western Sahara|YEM Yemen|ZMB Zambia|ZWE Zimbabwe";
  var KRAJE = KRAJE_TXT.split("|").map(function (k) { return [k.slice(0, 3), k.slice(4) + " (" + k.slice(0, 3) + ")"]; });

  // [klucz, etykieta, wymagane (true / "dorosly" = tylko dorośli), podpowiedź, lista]
  var POLA = [
    ["nombre", "Nombre / First name", true, ""],
    ["apellido1", "Primer apellido / Surname", true, ""],
    ["apellido2", "Segundo apellido / Second surname", false, "required with Spanish DNI"],
    ["fecha_nacimiento", "Fecha de nacimiento / Date of birth", true, "dd/mm/aaaa"],
    ["nacionalidad", "Nacionalidad / Nationality", true, "", KRAJE],
    ["sexo", "Sexo / Sex", false, "", PLEC],
    ["tipo_documento", "Tipo de documento / Document type", "dorosly", "", DOKUMENTY],
    ["numero_documento", "Nº de documento / Document number", "dorosly", ""],
    ["soporte", "Nº de soporte / Support number", false, "only DNI / NIE"],
    ["telefono", "Teléfono / Phone", false, "phone or e-mail *"],
    ["correo", "Correo / E-mail", false, "phone or e-mail *"],
    ["parentesco", "Parentesco con el menor / Relationship to the child", false, "if travelling with a child", POKREWIENSTWO]
  ];
  var ADRES = [
    ["direccion", "Dirección / Address", true, "street, number, floor"],
    ["direccion2", "Dirección adicional / Additional address", false, ""],
    ["pais", "País de residencia / Country of residence", true, "", KRAJE],
    ["municipio", "Municipio / Town or city", true, ""],
    ["codigo_postal", "Código postal / Postcode", true, ""]
  ];

  // ---- tekst w kodowaniu WinAnsi (czcionka Helvetica wbudowana w każdy czytnik PDF) ----
  var EXTRA = { "–": 0x96, "—": 0x97, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94,
    "€": 0x80, "…": 0x85, "•": 0x95 };
  function winAnsi(s) {
    var w = "";
    String(s == null ? "" : s).split("").forEach(function (z) {
      var k = z.charCodeAt(0);
      if (k < 256) { w += z; return; }
      if (EXTRA[z]) { w += String.fromCharCode(EXTRA[z]); return; }
      var b = z.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L");
      w += (b.length === 1 && b.charCodeAt(0) < 256) ? b : "?";
    });
    return w;
  }
  function str(s) { return "(" + winAnsi(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)") + ")"; }
  function szer(s, rozm, gruby) {
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      var z = s[i];
      if (" il.,:;'|!jft()[]/-".indexOf(z) >= 0) w += 0.29;
      else if ("mwMW".indexOf(z) >= 0) w += 0.85;
      else if (z >= "A" && z <= "Z") w += 0.68;
      else w += 0.54;
    }
    return w * rozm * (gruby ? 1.06 : 1);
  }
  function zawin(s, rozm, maks, gruby) {
    var linie = [], biez = "";
    String(s).split(" ").forEach(function (slowo) {
      var prob = biez ? biez + " " + slowo : slowo;
      if (szer(prob, rozm, gruby) > maks && biez) { linie.push(biez); biez = slowo; } else biez = prob;
    });
    if (biez) linie.push(biez);
    return linie;
  }
  function liczba(x) { return (Math.round(x * 100) / 100).toString(); }

  function zbuduj(dane) {
    var obiekty = [];
    function dodaj(t) { obiekty.push(t); return obiekty.length; }
    function strumien(tresc, slownik) {
      return "<< " + (slownik || "") + " /Length " + tresc.length + " >>\nstream\n" + tresc + "\nendstream";
    }
    dodaj(""); dodaj("");
    var HELV = dodaj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    var BOLD = dodaj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    var CZCIONKI = "/Font << /Helv " + HELV + " 0 R /HeBo " + BOLD + " 0 R >>";
    var strony = [], pola = [];
    // listy wyboru są wspólne dla wszystkich pól tego samego rodzaju (jeden obiekt /Opt)
    var opcje = new Map();
    function obiektOpcji(lista) {
      if (!opcje.has(lista)) opcje.set(lista, dodaj("[" + lista.map(function (o) { return "[" + str(o[0]) + " " + str(o[1]) + "]"; }).join(" ") + "]"));
      return opcje.get(lista);
    }

    dane.osoby.forEach(function (os, idx) {
      var nrOs = idx + 1, c = [], adnotacje = [];
      function tekst(x, y, rozm, s, gruby, szary) {
        c.push("BT /" + (gruby ? "HeBo" : "Helv") + " " + rozm + " Tf " + (szary || 0) + " g " + liczba(x) + " " + liczba(y) + " Td " + str(s) + " Tj ET");
      }
      function pole(x, y, w, h, nazwa, opis, wymagane, lista) {
        var wyglad = "0.93 0.95 1 rg 0 0 " + liczba(w) + " " + liczba(h) + " re f 0.45 G 0.8 w 0.4 0.4 " + liczba(w - 0.8) + " " + liczba(h - 0.8) + " re S";
        if (lista) wyglad += " 0.35 g " + liczba(w - 14) + " " + liczba(h / 2 + 2.5) + " m " + liczba(w - 6) + " " + liczba(h / 2 + 2.5) + " l " + liczba(w - 10) + " " + liczba(h / 2 - 2.5) + " l f";
        var ap = dodaj(strumien(wyglad, "/Type /XObject /Subtype /Form /BBox [0 0 " + liczba(w) + " " + liczba(h) + "] /Resources << " + CZCIONKI + " >>"));
        var ff = (wymagane ? 2 : 0) + (lista ? 131072 : 0);   // 2 = wymagane, 131072 = lista rozwijana (combo)
        var id = dodaj("<< /Type /Annot /Subtype /Widget /FT /" + (lista ? "Ch" : "Tx") + " /F 4 /T " + str(nazwa) + " /TU " + str(opis) +
          (lista ? " /Opt " + obiektOpcji(lista) + " 0 R" : "") +
          " /Rect [" + [x, y, x + w, y + h].map(liczba).join(" ") + "] /DA (/Helv 10 Tf 0 g)" +
          " /MK << /BG [0.93 0.95 1] /BC [0.45 0.45 0.45] >> /AP << /N " + ap + " 0 R >>" + (ff ? " /Ff " + ff : "") + " >>");
        adnotacje.push(id); pola.push(id);
      }

      var y = H - M - 16;
      tekst(M, y, 18, "PARTE DE VIAJEROS", true);
      tekst(M + 215, y + 2, 9, "Sistema de HOSPEDAJES · Guest registration form", false, 0.35);
      y -= 16;
      tekst(M, y, 8.5, "Puede rellenar este formulario en el móvil o el ordenador. You can fill in this form on your phone or computer.", false, 0.35);

      y -= 70;
      c.push("0.95 g " + liczba(M) + " " + liczba(y) + " " + liczba(SZER) + " 60 re f");
      var kol = SZER / 4;
      [["Reserva / Booking", dane.nr], ["Alojamiento / Property", dane.obiekt],
       ["Entrada – Salida / Check-in – Check-out", dane.termin], ["Nº viajeros / Guests", dane.liczba + "  (" + dane.sklad + ")"]]
        .forEach(function (k, i) {
          var x = M + 8 + i * kol;
          zawin(k[0], 7, kol - 12).forEach(function (l, j) { tekst(x, y + 48 - j * 8, 7, l, false, 0.35); });
          zawin(String(k[1]), 9.5, kol - 12, true).slice(0, 3).forEach(function (l, j) { tekst(x, y + 30 - j * 11, 9.5, l, true); });
        });

      y -= 26;
      var rola = os.dziecko ? "Menor / Under 18" : "Adulto / Adult";
      if (os.dziecko && os.wiek !== undefined && os.wiek !== "") rola += " · " + os.wiek + " años / years";
      c.push("0.11 0.14 0.19 RG 1.5 w " + M + " " + liczba(y + 18) + " m " + liczba(W - M) + " " + liczba(y + 18) + " l S");
      tekst(M, y, 13, "Viajero / Guest " + nrOs + " de " + dane.osoby.length + "  ·  " + rola, true);
      y -= 13;
      tekst(M, y, 8, os.dziecko
        ? "Los datos de menores los facilita el adulto que les acompaña. Details of a child are provided by the accompanying adult."
        : "Campos con * obligatorios. Fields marked * are required. Fields with a small arrow are lists: tap to choose.", false, 0.35);

      function sekcja(tytul, lista) {
        y -= 22;
        tekst(M, y, 9, tytul, true, 0.2);
        var kw = (SZER - 14) / 2, i = 0;
        lista.forEach(function (p) {
          if (p[0] === "parentesco" && (os.dziecko || !dane.maDzieci)) return;   // pokrewieństwo tylko u dorosłych, gdy są dzieci
          var wym = p[2] === "dorosly" ? !os.dziecko : p[2] === true;
          var podp = p[3];
          if (p[2] === "dorosly" && os.dziecko) podp = "not required under 18";
          var x = M + (i % 2) * (kw + 14);
          if (i % 2 === 0) y -= 38;
          var etyk = p[1] + (wym ? " *" : "");
          tekst(x, y + 26, 8, etyk, false, 0.15);
          if (podp) tekst(x + szer(etyk, 8) + 4, y + 26, 7, "(" + podp + ")", false, 0.5);
          pole(x, y, kw, 21, "v" + nrOs + "_" + p[0], p[1], wym, p[4]);
          i++;
        });
      }
      sekcja("DATOS DEL VIAJERO / GUEST DETAILS", POLA);
      sekcja("DOMICILIO DEL VIAJERO / HOME ADDRESS", ADRES);

      y -= 22;
      if (!os.dziecko) {
        zawin("Declaro que he leído el reglamento vigente en la urbanización y me comprometo a cumplirlo durante mi estancia.", 8.5, SZER)
          .forEach(function (l) { tekst(M, y, 8.5, l); y -= 11; });
        zawin("I confirm that I have read the rules and regulations applicable to the estate and undertake to comply with them during my stay.", 8.5, SZER)
          .forEach(function (l) { tekst(M, y, 8.5, l, false, 0.35); y -= 11; });
      }
      y -= 30;
      var kw2 = (SZER - 14) / 2;
      tekst(M, y + 26, 8, "Fecha / Date *", false, 0.15);
      tekst(M + szer("Fecha / Date *", 8) + 4, y + 26, 7, "(dd/mm/aaaa)", false, 0.5);
      pole(M, y, kw2, 21, "v" + nrOs + "_fecha_firma", "Fecha / Date", true);
      var podpis = os.dziecko ? "Adulto acompañante / Accompanying adult (nombre / name) *"
                              : "Firma: nombre y apellidos / Signature: full name *";
      tekst(M + kw2 + 14, y + 26, 8, podpis, false, 0.15);
      pole(M + kw2 + 14, y, kw2, 21, "v" + nrOs + "_firma", podpis.replace(" *", ""), true);

      zawin("Real Decreto 933/2021, de 26 de octubre, por el que se establecen las obligaciones de registro documental e información de las personas físicas o jurídicas que ejercen actividades de hospedaje y alquiler de vehículos a motor.", 6.5, SZER)
        .forEach(function (l, j) { tekst(M, M - 8 - j * 8 + 16, 6.5, l, false, 0.45); });

      if (idx === 0) {
        // ukryte pole z numerem rezerwacji (tylko do odczytu): po nim dashboard rozpozna odesłaną kartę
        var ukr = dodaj("<< /Type /Annot /Subtype /Widget /FT /Tx /F 6 /Ff 1 /T (reserva) /V " + str(dane.nr) +
          " /Rect [0 0 0 0] /DA (/Helv 8 Tf 0 g) >>");
        adnotacje.push(ukr); pola.push(ukr);
      }

      var tresc = dodaj(strumien(c.join("\n")));
      strony.push({ tresc: tresc, adnotacje: adnotacje });
    });

    var numeryStron = strony.map(function (s) {
      return dodaj("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + liczba(W) + " " + liczba(H) + "] /Resources << " + CZCIONKI +
        " >> /Contents " + s.tresc + " 0 R /Annots [" + s.adnotacje.map(function (a) { return a + " 0 R"; }).join(" ") + "] >>");
    });
    obiekty[1] = "<< /Type /Pages /Kids [" + numeryStron.map(function (n) { return n + " 0 R"; }).join(" ") + "] /Count " + numeryStron.length + " >>";
    obiekty[0] = "<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [" + pola.map(function (p) { return p + " 0 R"; }).join(" ") +
      "] /NeedAppearances true /DA (/Helv 0 Tf 0 g) /DR << " + CZCIONKI + " >> >> >>";
    var info = dodaj("<< /Title " + str("Parte de viajeros " + dane.nr) + " /Subject " + str("PB-SES reserva " + dane.nr) + " /Producer (PB dashboard v2) >>");

    var wynik = "%PDF-1.7\n%âãÏÓ\n", pozycje = [];
    obiekty.forEach(function (t, i) { pozycje.push(wynik.length); wynik += (i + 1) + " 0 obj\n" + t + "\nendobj\n"; });
    var xref = wynik.length;
    wynik += "xref\n0 " + (obiekty.length + 1) + "\n0000000000 65535 f \n" +
      pozycje.map(function (p) { return ("0000000000" + p).slice(-10) + " 00000 n \n"; }).join("") +
      "trailer\n<< /Size " + (obiekty.length + 1) + " /Root 1 0 R /Info " + info + " 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
    var bajty = new Uint8Array(wynik.length);
    for (var i = 0; i < wynik.length; i++) bajty[i] = wynik.charCodeAt(i) & 0xff;
    return bajty;
  }

  return { zbuduj: zbuduj, POLA: POLA, ADRES: ADRES, KRAJE: KRAJE, DOKUMENTY: DOKUMENTY, PLEC: PLEC, POKREWIENSTWO: POKREWIENSTWO, wersja: 2 };
})();
