// KARTA REJESTRACYJNA JAKO PDF DO WYPEŁNIENIA (pola formularza, np. w telefonie)
// Tworzy plik PDF w przeglądarce, bez bibliotek i bez internetu. Nic nie wysyła.
// Jedna strona A4 na osobę. Pola są puste: wypełnia je gość. Wpisane z góry są tylko dane rezerwacji
// (numer, apartament, termin, liczba osób) - bez imienia i nazwiska gościa.
// Użycie: KartaPdf.pobierz(dane, "nazwa-pliku.pdf"), dane opisane przy funkcji zbuduj().

var KartaPdf = (function () {
  var W = 595.28, H = 841.89, M = 40, SZER = W - 2 * M;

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

  // przybliżona szerokość tekstu w Helvetice (do zawijania)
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

  // ---- budowa PDF ----
  // dane = { nr, obiekt, termin, liczba, sklad, osoby: [{ dziecko: bool, wiek }], pola: [[etykieta, wymagane, podpowiedz]], adres: [...] }
  function zbuduj(dane) {
    var obiekty = [];                       // treść obiektów; numer obiektu = indeks + 1
    function dodaj(t) { obiekty.push(t); return obiekty.length; }
    function strumien(tresc, slownik) {
      return "<< " + (slownik || "") + " /Length " + tresc.length + " >>\nstream\n" + tresc + "\nendstream";
    }
    dodaj(""); dodaj("");                   // 1: katalog, 2: drzewo stron (uzupełniane na końcu)
    var HELV = dodaj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    var BOLD = dodaj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    var CZCIONKI = "/Font << /Helv " + HELV + " 0 R /HeBo " + BOLD + " 0 R >>";
    var strony = [], pola = [];

    function nazwaPola(osoba, etykieta) {
      return "v" + osoba + "_" + winAnsi(etykieta.split(" / ")[0]).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    }

    dane.osoby.forEach(function (os, idx) {
      var nrOs = idx + 1, c = [], adnotacje = [];
      function tekst(x, y, rozm, s, gruby, szary) {
        c.push("BT /" + (gruby ? "HeBo" : "Helv") + " " + rozm + " Tf " + (szary || 0) + " g " + liczba(x) + " " + liczba(y) + " Td " + str(s) + " Tj ET");
      }
      function pole(x, y, w, h, nazwa, opis, wymagane) {
        // y = dolna krawędź pola
        var wyglad = "0.93 0.95 1 rg 0 0 " + liczba(w) + " " + liczba(h) + " re f 0.45 G 0.8 w 0.4 0.4 " + liczba(w - 0.8) + " " + liczba(h - 0.8) + " re S";
        var ap = dodaj(strumien(wyglad, "/Type /XObject /Subtype /Form /BBox [0 0 " + liczba(w) + " " + liczba(h) + "] /Resources << " + CZCIONKI + " >>"));
        var id = dodaj("<< /Type /Annot /Subtype /Widget /FT /Tx /F 4 /T " + str(nazwa) + " /TU " + str(opis) +
          " /Rect [" + [x, y, x + w, y + h].map(liczba).join(" ") + "] /DA (/Helv 10 Tf 0 g)" +
          " /MK << /BG [0.93 0.95 1] /BC [0.45 0.45 0.45] >> /AP << /N " + ap + " 0 R >>" + (wymagane ? " /Ff 2" : "") + " >>");
        adnotacje.push(id); pola.push(id);
      }

      var y = H - M - 16;
      // nagłówek
      tekst(M, y, 18, "PARTE DE VIAJEROS", true);
      tekst(M + 215, y + 2, 9, "Sistema de HOSPEDAJES · Guest registration form", false, 0.35);
      y -= 16;
      tekst(M, y, 8.5, "Puede rellenar este formulario en el móvil o el ordenador. You can fill in this form on your phone or computer.", false, 0.35);

      // dane rezerwacji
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

      // osoba
      y -= 26;
      var rola = os.dziecko ? "Niño/a / Child" : "Adulto / Adult";
      if (os.dziecko && os.wiek !== undefined && os.wiek !== "") rola += " · " + os.wiek + " años / years";
      c.push("0.11 0.14 0.19 RG 1.5 w " + M + " " + liczba(y + 18) + " m " + liczba(W - M) + " " + liczba(y + 18) + " l S");
      tekst(M, y, 13, "Viajero / Guest " + nrOs + " de " + dane.osoby.length + "  ·  " + rola, true);
      y -= 13;
      tekst(M, y, 8, os.dziecko
        ? "Los datos de menores los facilita el adulto que les acompaña, indicando el parentesco. Details of a minor are provided by the accompanying adult."
        : "Los campos con * son obligatorios. Fields marked * are required.", false, 0.35);

      function sekcja(tytul, lista) {
        y -= 22;
        tekst(M, y, 9, tytul, true, 0.2);
        var kw = (SZER - 14) / 2;
        lista.forEach(function (p, i) {
          var x = M + (i % 2) * (kw + 14);
          if (i % 2 === 0) y -= 38;
          var etyk = p[0] + (p[1] ? " *" : "");
          tekst(x, y + 26, 8, etyk, false, 0.15);
          if (p[2]) tekst(x + szer(etyk, 8) + 4, y + 26, 7, "(" + p[2] + ")", false, 0.5);
          pole(x, y, kw, 21, nazwaPola(nrOs, p[0]), p[0], p[1]);
        });
      }
      sekcja("DATOS DEL VIAJERO / GUEST DETAILS", dane.pola);
      sekcja("DIRECCIÓN DEL VIAJERO / GUEST ADDRESS", dane.adres);

      // oświadczenie i podpis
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
      pole(M, y, kw2, 21, nazwaPola(nrOs, "fecha_firma"), "Fecha / Date", true);
      var podpis = os.dziecko ? "Adulto acompañante / Accompanying adult (nombre / name) *"
                              : "Firma: nombre y apellidos / Signature: full name *";
      tekst(M + kw2 + 14, y + 26, 8, podpis, false, 0.15);
      pole(M + kw2 + 14, y, kw2, 21, nazwaPola(nrOs, "firma"), podpis.replace(" *", ""), true);

      // stopka
      zawin("Real Decreto 933/2021, de 26 de octubre, por el que se establecen las obligaciones de registro documental e información de las personas físicas o jurídicas que ejercen actividades de hospedaje y alquiler de vehículos a motor.", 6.5, SZER)
        .forEach(function (l, j) { tekst(M, M - 8 - j * 8 + 16, 6.5, l, false, 0.45); });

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
    var info = dodaj("<< /Title " + str("Parte de viajeros " + dane.nr) + " /Producer (PB dashboard) >>");

    // złożenie pliku z tabelą położeń obiektów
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

  function pobierz(dane, nazwaPliku) {
    var blob = new Blob([zbuduj(dane)], { type: "application/pdf" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nazwaPliku;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }

  return { zbuduj: zbuduj, pobierz: pobierz };
})();
