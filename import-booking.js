// IMPORT REZERWACJI Z BOOKING.COM W PRZEGLĄDARCE (telefon lub komputer)
// Wierne przeniesienie narzedzia/import-booking.ps1. Plik czyta tylko przeglądarka: nic nie jest wysyłane.
// Wejście: zawartość pliku PDF (wydruk listy rezerwacji) albo HTML (zapisana strona).
// Użycie: const w = await ImportBooking.czytaj(arrayBuffer, "plik.pdf", znaneIdLokali);
// Wynik: { ok, rezerwacje, sposob, uklad, ostrzezenia, problemy, komunikat, diagnostyka }
// "diagnostyka" zawiera tylko liczby i rodzaje pól (bez danych gości) - można ją przekazać Claude.

var ImportBooking = (function () {
  "use strict";

  // ---------------- PDF: obiekty, strumienie, czcionki ----------------
  function bajtyNaTekst(u8) {                       // Latin-1: 1 bajt = 1 znak
    var s = "", K = 0x8000;
    for (var i = 0; i < u8.length; i += K) s += String.fromCharCode.apply(null, u8.subarray(i, i + K));
    return s;
  }
  function tekstNaBajty(s) {
    var u = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 0xff;
    return u;
  }
  // FlateDecode: własne rozpakowanie (deflate, RFC 1951), niezależne od przeglądarki telefonu.
  // Przy błędzie zwraca to, co udało się odczytać (jak wersja PowerShell).
  var LBASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
  var LEXT = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  var DBASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
  var DEXT = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  var KOLEJNOSC = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
  function drzewo(dl, od, n) {
    var t = { ile: new Uint16Array(16), sym: new Uint16Array(n) }, offs = new Uint16Array(16), i;
    for (i = 0; i < n; i++) t.ile[dl[od + i]]++;
    t.ile[0] = 0;
    for (i = 1; i < 16; i++) offs[i] = offs[i - 1] + t.ile[i - 1];
    for (i = 0; i < n; i++) if (dl[od + i]) t.sym[offs[dl[od + i]]++] = i;
    return t;
  }
  var STALE_L, STALE_D;
  (function () {
    var l = new Uint8Array(288), i;
    for (i = 0; i < 144; i++) l[i] = 8; for (; i < 256; i++) l[i] = 9; for (; i < 280; i++) l[i] = 7; for (; i < 288; i++) l[i] = 8;
    STALE_L = drzewo(l, 0, 288);
    var d = new Uint8Array(30); for (i = 0; i < 30; i++) d[i] = 5;
    STALE_D = drzewo(d, 0, 30);
  })();
  function inflate(we) {
    var poz = 0, bity = 0, ileBitow = 0;
    var wy = new Uint8Array(Math.max(1024, we.length * 4)), dl = 0;
    if (we.length > 2 && (we[0] & 0x0f) === 8 && ((we[0] << 8) | we[1]) % 31 === 0) poz = 2; // nagłówek zlib
    function bit() {
      if (!ileBitow) { if (poz >= we.length) throw 0; bity = we[poz++]; ileBitow = 8; }
      var b = bity & 1; bity >>= 1; ileBitow--; return b;
    }
    function bitow(n, baza) { var v = 0; for (var i = 0; i < n; i++) v |= bit() << i; return v + (baza || 0); }
    function znak(t) {
      var kod = 0, pierwszy = 0, idx = 0;
      for (var d = 1; d < 16; d++) {
        kod |= bit(); var ile = t.ile[d];
        if (kod - pierwszy < ile) return t.sym[idx + kod - pierwszy];
        idx += ile; pierwszy += ile; pierwszy <<= 1; kod <<= 1;
      }
      throw 0;
    }
    function zapewnij(n) { if (dl + n > wy.length) { var nw = new Uint8Array(Math.max(wy.length * 2, dl + n)); nw.set(wy.subarray(0, dl)); wy = nw; } }
    try {
      var ostatni;
      do {
        ostatni = bit(); var typ = bitow(2);
        if (typ === 0) {
          ileBitow = 0;
          if (poz + 4 > we.length) throw 0;
          var len = we[poz] | (we[poz + 1] << 8); poz += 4;
          zapewnij(len);
          for (var k = 0; k < len; k++) { if (poz >= we.length) throw 0; wy[dl++] = we[poz++]; }
          continue;
        }
        var tl, td;
        if (typ === 1) { tl = STALE_L; td = STALE_D; }
        else if (typ === 2) {
          var hlit = bitow(5, 257), hdist = bitow(5, 1), hclen = bitow(4, 4), dlk = new Uint8Array(19), i;
          for (i = 0; i < hclen; i++) dlk[KOLEJNOSC[i]] = bitow(3);
          var tk = drzewo(dlk, 0, 19), dlugosci = new Uint8Array(hlit + hdist), n = 0;
          while (n < hlit + hdist) {
            var s = znak(tk), pow, wart = 0;
            if (s < 16) { dlugosci[n++] = s; continue; }
            if (s === 16) { if (!n) throw 0; wart = dlugosci[n - 1]; pow = bitow(2, 3); }
            else if (s === 17) pow = bitow(3, 3); else pow = bitow(7, 11);
            while (pow-- && n < hlit + hdist) dlugosci[n++] = wart;
          }
          tl = drzewo(dlugosci, 0, hlit); td = drzewo(dlugosci, hlit, hdist);
        } else throw 0;
        for (;;) {
          var sym = znak(tl);
          if (sym === 256) break;
          if (sym < 256) { zapewnij(1); wy[dl++] = sym; continue; }
          sym -= 257; if (sym >= 29) throw 0;
          var dlug = bitow(LEXT[sym], LBASE[sym]), ds = znak(td);
          if (ds >= 30) throw 0;
          var odl = bitow(DEXT[ds], DBASE[ds]);
          if (odl > dl) throw 0;
          zapewnij(dlug);
          for (var j = 0; j < dlug; j++, dl++) wy[dl] = wy[dl - odl];
        }
      } while (!ostatni);
    } catch (e) { if (e !== 0) throw e; return { dane: wy.subarray(0, dl), blad: true }; }
    return { dane: wy.subarray(0, dl), blad: false };
  }
  var bledyRozpakowania = 0;
  async function rozpakuj(surowe) {
    var w = inflate(tekstNaBajty(surowe));
    if (w.blad && !w.dane.length) bledyRozpakowania++;
    return bajtyNaTekst(w.dane);
  }

  function hexNaTekst(hex) {
    var s = "";
    for (var i = 0; i + 3 < hex.length; i += 4) s += String.fromCharCode(parseInt(hex.substr(i, 4), 16));
    return s;
  }
  function czytajCMap(t) {
    var mapa = new Map(), m, b;
    var reChar = /beginbfchar([\s\S]*?)endbfchar/g;
    while ((b = reChar.exec(t))) {
      var re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
      while ((m = re.exec(b[1]))) mapa.set(parseInt(m[1], 16), hexNaTekst(m[2]));
    }
    var reRange = /beginbfrange([\s\S]*?)endbfrange/g;
    while ((b = reRange.exec(t))) {
      var re2 = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(<[0-9A-Fa-f]+>|\[[^\]]*\])/g;
      while ((m = re2.exec(b[1]))) {
        var lo = parseInt(m[1], 16), hi = parseInt(m[2], 16), cel = m[3];
        if (cel.charAt(0) === "[") {
          var el = cel.match(/<([0-9A-Fa-f]+)>/g) || [];
          for (var c = lo; c <= hi && (c - lo) < el.length; c++) mapa.set(c, hexNaTekst(el[c - lo].slice(1, -1)));
        } else {
          var start = cel.replace(/^<+|>+$/g, "");
          if (start.length < 4) continue;
          var baza = parseInt(start.substr(start.length - 4), 16);
          var pref = hexNaTekst(start.substr(0, start.length - 4));
          for (var c2 = lo; c2 <= hi; c2++) mapa.set(c2, pref + String.fromCharCode(baza + c2 - lo));
        }
      }
    }
    return mapa;
  }

  async function wczytajObiektyPdf(s, st) {
    var obj = new Map(), m;
    var re = /(\d+)\s+0\s+obj([\s\S]*?)endobj/g;
    while ((m = re.exec(s))) {
      var body = m[2], dict = body, strm = null;
      var si = body.indexOf("stream");
      if (si >= 0) {
        dict = body.substring(0, si);
        var p = si + 6;
        if (p < body.length && body.charAt(p) === "\r") p++;
        if (p < body.length && body.charAt(p) === "\n") p++;
        var ei = body.lastIndexOf("endstream"); if (ei < p) ei = body.length;
        var raw = body.substring(p, ei);
        strm = /\/FlateDecode/i.test(dict) ? await rozpakuj(raw) : raw;
      }
      obj.set(parseInt(m[1], 10), { dict: dict, strm: strm, poz: m.index });   // późniejsza wersja (aktualizacja pliku) wygrywa
    }
    // obiekty spakowane w strumieniach obiektów (ObjStm)
    Array.from(obj.keys()).forEach(function (k) {
      var o = obj.get(k), mf;
      if (/\/Type\s*\/ObjStm/i.test(o.dict) && o.strm && (mf = o.dict.match(/\/First\s+(\d+)/i))) {
        var first = parseInt(mf[1], 10);
        var pary = [], mp, rp = /(\d+)\s+(\d+)/g, glowa = o.strm.substring(0, Math.min(first, o.strm.length));
        while ((mp = rp.exec(glowa))) pary.push([parseInt(mp[1], 10), parseInt(mp[2], 10)]);
        for (var i = 0; i < pary.length; i++) {
          var nr = pary[i][0], od = first + pary[i][1];
          var dok = i + 1 < pary.length ? first + pary[i + 1][1] : o.strm.length;
          var byl = obj.get(nr);
          if ((!byl || byl.poz < o.poz) && od < o.strm.length && dok > od) obj.set(nr, { dict: o.strm.substring(od, dok), strm: null, poz: o.poz });
        }
      }
    });
    var mp2 = s.match(/\/Producer\s*\(([^)]{0,60})\)/i);
    st.producent = mp2 ? mp2[1].replace(/[^\w ./-]/g, "") : "";
    return obj;
  }

  function slownik(obj, d, klucz) {
    if (!d) return "";
    var m = new RegExp("/" + klucz + "(?![A-Za-z])\\s*(\\d+\\s+0\\s+R|<<)").exec(d);
    if (!m) return "";
    var ref = /^(\d+)/.exec(m[1]);
    if (ref) { var o = obj.get(parseInt(ref[1], 10)); return o ? o.dict : ""; }
    var j = m.index + m[0].length - 2, glab = 0;
    for (var k = j; k < d.length - 1; k++) {
      var dw = d.substr(k, 2);
      if (dw === "<<") { glab++; k++; }
      else if (dw === ">>") { glab--; k++; if (glab === 0) return d.substring(j, k + 1); }
    }
    return "";
  }
  function mapaNazw(d) {
    var h = new Map(), m, re = /\/([^\s\/<>\[\]()]+)\s+(\d+)\s+0\s+R/g;
    while ((m = re.exec(d))) h.set(m[1], parseInt(m[2], 10));
    return h;
  }
  function zasoby(obj, nr) {
    var d = obj.get(nr) ? obj.get(nr).dict : null, licz = 0, m;
    while (d && !/\/Resources/i.test(d) && licz < 20) {
      licz++;
      d = ((m = d.match(/\/Parent\s+(\d+)\s+0\s+R/i)) && obj.get(parseInt(m[1], 10))) ? obj.get(parseInt(m[1], 10)).dict : null;
    }
    if (!d) return { font: new Map(), xobj: new Map() };
    var res = slownik(obj, d, "Resources");
    return { font: mapaNazw(slownik(obj, res, "Font")), xobj: mapaNazw(slownik(obj, res, "XObject")) };
  }

  // ---------------- tekst stron ----------------
  var TOK = /\/[^\s\/\[\]<>()]+|<[0-9A-Fa-f\s]*>|\((?:\\[\s\S]|[^\\)])*\)|\[|\]|[-+]?(?:\d+\.?\d*|\.\d+)|[A-Za-z'"*]+/g;
  function liczba(v) { var x = parseFloat(v); return isNaN(x) ? 0 : x; }

  function tekstPdf(obj, tryb, st) {
    var S = { linie: [], komorka: [], bufor: "", czc: new Map(), bdc: false, poz: [] };
    st.strony = 0; st.tresci = 0; st.warstwy = 0; st.tekst = 0; st.znaki = 0; st.bezMapy = 0;

    function czcionka(nr) {
      if (nr === undefined || nr === null) return null;
      if (S.czc.has(nr)) return S.czc.get(nr);
      var f = { mapa: new Map(), dwa: false, szer: new Map(), dom: 500 }, o = obj.get(nr), m;
      if (o) {
        f.dwa = /\/Subtype\s*\/Type0/i.test(o.dict);
        if ((m = o.dict.match(/\/ToUnicode\s+(\d+)\s+0\s+R/i))) { var cm = obj.get(parseInt(m[1], 10)); if (cm && cm.strm) f.mapa = czytajCMap(cm.strm); }
        // szerokości znaków (do położenia słów): /Widths (czcionki proste) albo /W (Type0)
        var tablica = function (d, klucz) {
          var r = new RegExp("/" + klucz + "\\s*(\\d+)\\s+0\\s+R").exec(d);
          if (r) { var oo = obj.get(parseInt(r[1], 10)); return oo ? oo.dict : ""; }
          var i = d.search(new RegExp("/" + klucz + "\\s*\\[")); if (i < 0) return "";
          var j = d.indexOf("[", i), gl = 0;
          for (var k = j; k < d.length; k++) { if (d[k] === "[") gl++; else if (d[k] === "]" && --gl === 0) return d.substring(j, k + 1); }
          return "";
        };
        if (f.dwa) {
          var dd = tablica(o.dict, "DescendantFonts"), rf = /(\d+)\s+0\s+R/.exec(dd), pot = rf ? obj.get(parseInt(rf[1], 10)) : null;
          if (pot) {
            var dw = /\/DW\s+(\d+)/.exec(pot.dict); f.dom = dw ? +dw[1] : 1000;
            var wt = tablica(pot.dict, "W").replace(/^\[|\]$/g, ""), tok = wt.match(/\[[^\]]*\]|[-\d.]+/g) || [];
            for (var a = 0; a < tok.length;) {
              var c1 = +tok[a];
              if (tok[a + 1] && tok[a + 1][0] === "[") { tok[a + 1].replace(/[\[\]]/g, " ").trim().split(/\s+/).forEach(function (v, q) { f.szer.set(c1 + q, +v); }); a += 2; }
              else { for (var c = c1; c <= +tok[a + 1]; c++) f.szer.set(c, +tok[a + 2]); a += 3; }
            }
          }
        } else {
          var fc = /\/FirstChar\s+(\d+)/.exec(o.dict), ws = tablica(o.dict, "Widths");
          if (fc && ws) ws.replace(/[\[\]]/g, " ").trim().split(/\s+/).forEach(function (v, q) { f.szer.set(+fc[1] + q, +v); });
        }
      }
      S.czc.set(nr, f);
      return f;
    }
    function szerKodu(font, kod) { G.szer += font ? (font.szer.has(kod) ? font.szer.get(kod) : font.dom) : 500; }
    function dekoduj(s, font) {
      var w = "";
      if (s.charAt(0) === "<") {
        var hex = s.replace(/^<+|>+$/g, "").replace(/\s/g, ""), krok = font && font.dwa ? 4 : 2;
        for (var i = 0; i + krok <= hex.length; i += krok) {
          var kod = parseInt(hex.substr(i, krok), 16);
          szerKodu(font, kod);
          if (font && font.mapa.has(kod)) w += font.mapa.get(kod);
          else if (!font || font.mapa.size === 0) w += String.fromCharCode(kod);
          else st.bezMapy++;
        }
      } else if (s.charAt(0) === "(") {
        var ESC = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
        var t = s.substring(1, s.length - 1).replace(/\\([0-7]{1,3}|\r\n|[\s\S])/g, function (c, x) {
          if (/^[0-7]/.test(x)) return String.fromCharCode(parseInt(x, 8) & 0xff);
          if (x === "\r\n" || x === "\n" || x === "\r") return "";
          return ESC[x] || x;
        });
        for (var j = 0; j < t.length; j++) {
          var k = t.charCodeAt(j);
          szerKodu(font, k);
          w += (font && font.mapa.has(k)) ? font.mapa.get(k) : t.charAt(j);
        }
      }
      st.znaki += w.length;
      return w;
    }
    function dodajLinie() {
      var l = S.bufor.trim();
      if (l) { if (tryb === "linie") S.linie.push(l); else S.komorka.push(l); }
      S.bufor = "";
    }
    function zamknijKomorke() {
      dodajLinie();
      if (S.komorka.length) {
        var t = "";
        S.komorka.forEach(function (l) { if (t === "") t = l; else if (/\p{L}-$/u.test(t)) t += l; else t += " " + l; });
        S.linie.push(t);
        S.komorka = [];
      }
    }
    // Położenie tekstu na stronie (do składania tabeli według położenia słów)
    function mnoz(a, b) {
      return [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
              a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
    }
    var JED = [1, 0, 0, 1, 0, 0];
    var G = { ctm: JED, stosCtm: [], tm: JED, tlm: JED, tl: 0, fs: 0, nowa: true, strona: 0, szer: 0 };
    function liczbyZe(stos, n) { var w = stos.slice(-n).map(liczba); while (w.length < n) w.unshift(0); return w; }
    // tekst: odczytany napis; tx: jego szerokość w jednostkach tekstu (po niej przesuwamy pozycję)
    function zapiszPozycje(tekst, tx) {
      var trm = mnoz(G.tm, G.ctm), skala = Math.hypot(trm[0], trm[1]);
      var ost = S.poz[S.poz.length - 1];
      if (tekst) {
        if (!G.nowa && ost && ost.s === G.strona) { ost.t += tekst; ost.k = trm[4] + tx * skala; }
        else {
          S.poz.push({ s: G.strona, x: trm[4], k: trm[4] + tx * skala, y: -trm[5], h: Math.abs(G.fs * Math.hypot(trm[2], trm[3])) || 10, t: tekst });
          G.nowa = false;
        }
      }
      G.tm = mnoz([1, 0, 0, 1, tx, 0], G.tm);
    }
    function parsuj(t, zas, gleb) {
      var stos = [], font = null, y = null, m;
      TOK.lastIndex = 0;
      var tokeny = t.match(TOK) || [];
      for (var n = 0; n < tokeny.length; n++) {
        var v = tokeny[n];
        if (v === "BDC" || v === "BMC" || v === "EMC") { if (tryb === "komorki") zamknijKomorke(); S.bdc = true; stos = []; }
        else if (v === "BT") { G.tm = G.tlm = JED; G.nowa = true; stos = []; }
        else if (v === "ET") { dodajLinie(); if (!S.bdc) zamknijKomorke(); stos = []; }
        else if (v === "q") { G.stosCtm.push(G.ctm); stos = []; }
        else if (v === "Q") { if (G.stosCtm.length) G.ctm = G.stosCtm.pop(); stos = []; }
        else if (v === "cm") { G.ctm = mnoz(liczbyZe(stos, 6), G.ctm); stos = []; }
        else if (v === "TL") { G.tl = liczbyZe(stos, 1)[0]; stos = []; }
        else if (v === "Tf") { if (stos.length >= 2) { font = czcionka(zas.font.get(String(stos[stos.length - 2]).replace(/^\/+/, ""))); G.fs = liczba(stos[stos.length - 1]); } stos = []; }
        else if (v === "Do") {
          if (stos.length && gleb < 8) {
            var nr = zas.xobj.get(String(stos[stos.length - 1]).replace(/^\/+/, "")), o = obj.get(nr);
            if (nr !== undefined && o && o.strm && /\/Subtype\s*\/Form/i.test(o.dict)) {
              st.warstwy++;
              var zapCtm = G.ctm, mm = o.dict.match(/\/Matrix\s*\[([^\]]*)\]/);
              if (mm) { var mv = mm[1].trim().split(/\s+/).map(liczba); if (mv.length === 6) G.ctm = mnoz(mv, G.ctm); }
              parsuj(o.strm, /\/Resources/i.test(o.dict) ? zasoby(obj, nr) : zas, gleb + 1);
              G.ctm = zapCtm;
            }
          }
          stos = [];
        }
        else if (v === "Tj" || v === "'" || v === "\"") {
          st.tekst++;
          if (v !== "Tj") { G.tlm = mnoz([1, 0, 0, 1, 0, -G.tl], G.tlm); G.tm = G.tlm; G.nowa = true; }
          if (stos.length && typeof stos[stos.length - 1] === "string") { G.szer = 0; var dt = dekoduj(stos[stos.length - 1], font); S.bufor += dt; zapiszPozycje(dt, G.szer / 1000 * G.fs); }
          stos = [];
        }
        else if (v === "TJ") {
          st.tekst++;
          if (stos.length && Array.isArray(stos[stos.length - 1])) {
            var calyTJ = "", przes = 0;
            G.szer = 0;
            stos[stos.length - 1].forEach(function (e) {
              if (typeof e === "string" && (e.charAt(0) === "<" || e.charAt(0) === "(")) calyTJ += dekoduj(e, font);
              else { przes += liczba(e); if (liczba(e) < -250) calyTJ += " "; }
            });
            S.bufor += calyTJ; zapiszPozycje(calyTJ, (G.szer - przes) / 1000 * G.fs);
          }
          stos = [];
        }
        else if (v === "[") stos.push("[");
        else if (v === "]") {
          var i = stos.lastIndexOf("["), arr = [];
          if (i >= 0) { arr = stos.slice(i + 1); stos.length = i; }
          stos.push(arr);
        }
        else if (v === "Td" || v === "TD") {
          if (stos.length && Math.abs(liczba(stos[stos.length - 1])) > 0.01) dodajLinie();
          var tdv = liczbyZe(stos, 2);
          if (v === "TD") G.tl = -tdv[1];
          G.tlm = mnoz([1, 0, 0, 1, tdv[0], tdv[1]], G.tlm); G.tm = G.tlm; G.nowa = true;
          stos = [];
        }
        else if (v === "Tm") {
          if (stos.length) { var ny = liczba(stos[stos.length - 1]); if (y !== null && Math.abs(ny - y) > 0.01) dodajLinie(); y = ny; }
          G.tm = G.tlm = liczbyZe(stos, 6); G.nowa = true;
          stos = [];
        }
        else if (v === "T*") { dodajLinie(); G.tlm = mnoz([1, 0, 0, 1, 0, -G.tl], G.tlm); G.tm = G.tlm; G.nowa = true; stos = []; }
        else if (/^[A-Za-z*]+$/.test(v)) stos = [];
        else stos.push(v);
      }
    }

    // strony w kolejności
    var strony = [], korzen = null;
    obj.forEach(function (o, k) { if (korzen === null && /\/Type\s*\/Pages/i.test(o.dict) && !/\/Parent/i.test(o.dict)) korzen = k; });
    function dzieci(nr, g) {
      var o = obj.get(nr), m;
      if (!o || g > 20) return;
      if (/\/Type\s*\/Pages/i.test(o.dict)) {
        if ((m = o.dict.match(/\/Kids\s*\[([\s\S]*?)\]/i))) {
          var re = /(\d+)\s+0\s+R/g, k;
          while ((k = re.exec(m[1]))) dzieci(parseInt(k[1], 10), g + 1);
        }
      } else if (/\/Type\s*\/Page/i.test(o.dict)) strony.push(nr);
    }
    if (korzen !== null) dzieci(korzen, 0);
    st.strony = strony.length;

    strony.forEach(function (p) {
      var zas = zasoby(obj, p), d = obj.get(p).dict, tresci = [], m, forma = "brak";
      function odnosniki(t) { var re = /(\d+)\s+0\s+R/g, k, w = []; while ((k = re.exec(t))) w.push(parseInt(k[1], 10)); return w; }
      if ((m = d.match(/\/Contents\s+(\d+)\s+0\s+R/i))) { tresci = [parseInt(m[1], 10)]; forma = "odnośnik"; }
      else if ((m = d.match(/\/Contents\s*\[([\s\S]*?)\]/i))) { tresci = odnosniki(m[1]); forma = "lista(" + tresci.length + ")"; }
      // Treść może wskazywać na obiekt, który jest tylko listą odnośników (bez strumienia)
      var rozwiniete = [];
      tresci.forEach(function (c) {
        var o = obj.get(c);
        if (o && !o.strm && /^\s*\[/.test(o.dict)) { var lst = odnosniki(o.dict); rozwiniete = rozwiniete.concat(lst); forma += " → lista pośrednia(" + lst.length + ")"; }
        else rozwiniete.push(c);
      });
      tresci = rozwiniete;
      if (!st.strona1) {
        var o1 = tresci.length ? obj.get(tresci[0]) : null;
        st.strona1 = "treść: " + forma + ", obiekt istnieje: " + (o1 ? "tak" : "nie") +
          (o1 ? ", strumień: " + (o1.strm === null ? "brak" : o1.strm.length + " zn.") + ", filtr: " + ((o1.dict.match(/\/Filter\s*\/?\[?\s*\/(\w+)/) || ["", "brak"])[1]) +
                ", początek obiektu: " + o1.dict.replace(/\s+/g, " ").replace(/\([^)]*\)/g, "(…)").slice(0, 40) : "") +
          ", klucze strony: " + (d.match(/\/[A-Z][A-Za-z]+/g) || []).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 14).join("");
      }
      S.bdc = false;
      G.strona++; G.ctm = JED; G.stosCtm = []; G.nowa = true;
      tresci.forEach(function (c) { var o = obj.get(c); if (o && o.strm) { st.tresci++; parsuj(o.strm, zas, 0); } });
      zamknijKomorke();
    });
    st.czcionki = S.czc.size;
    return tryb === "pozycje" ? S.poz : S.linie;
  }

  function bezNaglowkow(linie) {
    return linie.filter(function (l) {
      return !/^\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4},?\s+\d{1,2}:\d{2}/i.test(l) && !/^(https?|file):\/\//i.test(l) &&
             !/^\d+\s*\/\s*\d+$/i.test(l) && !/^Rezerwacje\s*\S?\s*Booking\.com$/i.test(l);
    });
  }

  // Składanie tabeli według położenia słów (gdy PDF zapisuje każde słowo osobno, np. Chrome w telefonie).
  // Kolumny: położenie nagłówków. Wiersze: numery ID obiektu w pierwszej kolumnie; granica między
  // wierszami = największa pusta przerwa w pionie między kolejnymi ID. Komórka = słowa w obrębie wiersza
  // i kolumny, czytane z góry na dół, od lewej. Wynik: linie w układzie "zwykłym" (ID, potem reszta).
  var PIERWSZE = ["ID", "Nazwa", "Imię", "Zameldowanie", "Wyjazd", "Status", "Łączna", "Prowizja", "Numer", "Zarezerwowano"];
  function mediana(a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); return b[Math.floor(b.length / 2)]; }
  // Zamaskowany szkielet stron do diagnostyki: słowa spoza stałego słownika Bookinga -> "x",
  // cyfry -> "9". Odstęp między kolumnami -> " ‖ ". Na początku linii: strona i położenie x.
  var SLOWNIK = ("id obiektu nazwa imię i nazwisko gościa gość goście zameldowanie wyjazd przyjazd status łączna opłata opłaty prowizja numer rezerwacji rezerwacja " +
    "rezerwacje zarezerwowano dnia data dorosłych dorosły dorosłe dorosłego dziecko dzieci dziecka wiek lat ok odwołana odwołano anulowana anulowano potwierdzona " +
    "sty lut mar kwi maj cze lip sie wrz paź paz lis gru stycznia lutego marca kwietnia maja czerwca lipca sierpnia września października listopada grudnia " +
    "styczeń luty marzec kwiecień czerwiec lipiec sierpień wrzesień październik listopad grudzień " +
    "booking.com booking rezerwacje pobierz listę pokaż więcej strona z do od eur pln € płatność przez bezpośrednio karta kartą noc noce nocy osoba osoby osób " +
    "check-in check-out guest guests adult adults child children reservation booked status ok cancelled canceled arrival departure property name commission price total").split(" ");
  var MIES_SKROT = /^(sty|lut|mar|kwi|maj|cze|lip|sie|wrz|paź|paz|lis|gru)/i;
  function maska(t, sasiedzi) {
    var slowa = t.split(" ");
    return slowa.map(function (w, i) {
      var m = w.match(/^([^\p{L}\p{N}€]*)(.*?)([^\p{L}\p{N}€]*)$/u), r = m[2], low = r.toLowerCase().replace(/\.$/, "");
      if (!r) return w;
      // nazwy miesięcy (mogą być też nazwiskami, np. Lis, Maj) zostawiamy tylko obok liczby
      if (MIES_SKROT.test(low) && SLOWNIK.indexOf(low) >= 0) {
        var obok = (slowa[i - 1] || (sasiedzi && sasiedzi[0]) || "") + " " + (slowa[i + 1] || (sasiedzi && sasiedzi[1]) || "");
        return /\d/.test(obok) ? m[1] + r + m[3] : m[1] + "x" + m[3];
      }
      if (SLOWNIK.indexOf(low) >= 0 || SLOWNIK.indexOf(r.toLowerCase()) >= 0) return m[1] + r + m[3];
      if (/^[\d.,:\/-]+$/.test(r)) return m[1] + r.replace(/\d/g, "9") + m[3];
      return m[1] + "x" + m[3];
    }).join(" ");
  }
  function szkielet(el, h) {
    var wynik = [], strony = {};
    el.forEach(function (e) { (strony[e.s] = strony[e.s] || []).push(e); });
    Object.keys(strony).map(Number).sort(function (a, b) { return a - b; }).slice(0, 2).forEach(function (s) {
      var lin = [];
      strony[s].slice().sort(function (a, b) { return Math.abs(a.y - b.y) > h * 0.3 ? a.y - b.y : a.x - b.x; }).forEach(function (e) {
        var l = lin[lin.length - 1];
        if (l && Math.abs(l.y - e.y) <= h * 0.3) l.el.push(e); else lin.push({ y: e.y, el: [e] });
      });
      lin.slice(0, 45).forEach(function (l) {
        var t = "";
        l.el.forEach(function (e, i) {
          var odst = i ? e.x - l.el[i - 1].k : 0;
          var sas = [i ? l.el[i - 1].t.split(" ").pop() : "", l.el[i + 1] ? l.el[i + 1].t.split(" ")[0] : ""];
          t += (i ? (odst > h * 1.2 ? " ‖ " : " ") : "") + maska(e.t, sas);
        });
        wynik.push("s" + s + " x" + Math.round(l.el[0].x) + " y" + Math.round(l.y) + ": " + t);
      });
    });
    return wynik;
  }
  function ukladStron(poz, ctx) {
    var info = { naglowek: false, kolumny: 0, wiersze: 0 };
    ctx.pozycjeInfo = info;
    var widz = {}, el = [];
    poz.forEach(function (p) {
      var t = p.t.replace(/\s+/g, " ").trim(); if (!t) return;
      var k = p.s + "|" + Math.round(p.x) + "|" + Math.round(p.y) + "|" + t;
      if (widz[k]) return; widz[k] = 1;
      el.push({ s: p.s, x: p.x, k: p.k, y: p.y, h: p.h, t: t, sp: /\s$/.test(p.t), ps: /^\s/.test(p.t) });
    });
    if (!el.length) return [];
    var h = mediana(el.map(function (e) { return e.h; })) || 10;
    // kawałki tego samego słowa (bez odstępu między nimi) sklejamy
    el.sort(function (a, b) { return a.s - b.s || (Math.abs(a.y - b.y) > h * 0.3 ? a.y - b.y : a.x - b.x); });
    var slowa = [];
    el.forEach(function (e) {
      var p = slowa[slowa.length - 1];
      if (p && p.s === e.s && Math.abs(p.y - e.y) <= h * 0.3 && e.x >= p.x && e.x - p.k < h * 0.12) {
        p.t += (p.sp || e.ps ? " " : "") + e.t; p.k = Math.max(p.k, e.k); p.sp = e.sp;
      }
      else slowa.push({ s: e.s, x: e.x, k: e.k, y: e.y, h: e.h, t: e.t, sp: e.sp });
    });
    el = slowa;
    ctx.szkielet = szkielet(el, h);
    // nagłówek tabeli: słowo "Zameldowanie" i inne pierwsze słowa nagłówków w jego pobliżu
    var zam = el.filter(function (e) { return /^Zameldowanie/.test(e.t); })[0];
    if (!zam) { ctx.ostrzezenia.push("pozycje: nie znalazłem nagłówka tabeli (Zameldowanie)"); return []; }
    var wNagl = el.filter(function (e) { return e.s === zam.s && Math.abs(e.y - zam.y) <= 3 * h; });
    var starty = [];
    PIERWSZE.forEach(function (p) {
      var kand = wNagl.filter(function (e) { return e.t === p || e.t.indexOf(p + " ") === 0; })
        .sort(function (a, b) { return Math.abs(a.y - zam.y) - Math.abs(b.y - zam.y); })[0];
      if (kand && !starty.some(function (x) { return Math.abs(x - kand.x) < 1; })) starty.push(kand.x);
    });
    starty.sort(function (a, b) { return a - b; });
    if (starty.length < 4) { ctx.ostrzezenia.push("pozycje: za mało kolumn w nagłówku (" + starty.length + ")"); return []; }
    info.naglowek = true; info.kolumny = starty.length;
    var tol = Math.max(2, h * 0.4);
    function kolumna(x) { if (x < starty[0] - tol) return -1; var k = 0; for (var i = 1; i < starty.length; i++) if (x >= starty[i] - tol) k = i; return k; }
    var wynik = [], strony = {};
    el.forEach(function (e) { (strony[e.s] = strony[e.s] || []).push(e); });
    Object.keys(strony).map(Number).sort(function (a, b) { return a - b; }).forEach(function (s) {
      // pasma nagłówka tabeli na tej stronie (nagłówek może się powtarzać na każdej stronie)
      var pasma = strony[s].filter(function (e) { return /^Zameldowanie/.test(e.t); }).map(function (z) {
        var bl = strony[s].filter(function (e) { return Math.abs(e.y - z.y) <= 3 * h && PIERWSZE.indexOf(e.t.split(" ")[0]) >= 0; });
        return [Math.min.apply(null, bl.map(function (e) { return e.y; })) - h * 0.5, Math.max.apply(null, bl.map(function (e) { return e.y; })) + h * 1.2];
      });
      var naStronie = strony[s].filter(function (e) {
        if (kolumna(e.x) < 0) return false;
        return !pasma.some(function (p) { return e.y >= p[0] && e.y <= p[1]; });
      });
      var idy = naStronie.filter(function (e) { return kolumna(e.x) === 0 && /^\d{6,9}$/.test(e.t); }).sort(function (a, b) { return a.y - b.y; });
      // to samo ID w tym samym miejscu (powtórzona kolumna) liczymy raz
      idy = idy.filter(function (e, i) { return i === 0 || Math.abs(e.y - idy[i - 1].y) > h * 0.5; });
      if (!idy.length) return;
      var linieY = naStronie.map(function (e) { return e.y; }).sort(function (a, b) { return a - b; })
        .filter(function (y, i, a) { return i === 0 || y - a[i - 1] > h * 0.3; });
      function granica(y1, y2) {
        var ys = linieY.filter(function (y) { return y >= y1 - 0.01 && y <= y2 + 0.01; }), best = -1, gdzie = (y1 + y2) / 2;
        for (var i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] > best) { best = ys[i] - ys[i - 1]; gdzie = (ys[i] + ys[i - 1]) / 2; }
        return gdzie;
      }
      function skraj(y0, kierunek) {   // idziemy od ID w górę/dół, dopóki odstępy są jak w jednej komórce
        var ys = linieY.filter(function (y) { return kierunek < 0 ? y < y0 : y > y0; }).sort(function (a, b) { return kierunek < 0 ? b - a : a - b; });
        var ost = y0;
        for (var i = 0; i < ys.length; i++) { if (Math.abs(ys[i] - ost) > 1.8 * h) break; ost = ys[i]; }
        return ost + kierunek * h * 0.5;
      }
      for (var i = 0; i < idy.length; i++) {
        var gora = i === 0 ? skraj(idy[0].y, -1) : granica(idy[i - 1].y, idy[i].y);
        var dol = i === idy.length - 1 ? skraj(idy[i].y, 1) : granica(idy[i].y, idy[i + 1].y);
        var komorki = starty.map(function () { return []; });
        naStronie.forEach(function (e) { if (e.y > gora && e.y <= dol) komorki[kolumna(e.x)].push(e); });
        var linie = komorki.map(function (k) {
          return k.sort(function (a, b) { return Math.abs(a.y - b.y) > h * 0.3 ? a.y - b.y : a.x - b.x; })
            .reduce(function (t, e) { return t === "" ? e.t : (/\p{L}-$/u.test(t) ? t + e.t : t + " " + e.t); }, "").trim();
        });
        if (!/^\d{6,9}\b/.test(linie[0])) linie[0] = idy[i].t + " " + linie[0];
        linie.forEach(function (l) { if (l) wynik.push(l); });
        info.wiersze++;
      }
    });
    return wynik;
  }

  function czytajHtmlLinie(h) {
    h = h.replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, " ");
    h = h.replace(/<br\s*\/?>|<\/(div|td|th|tr|p|li|h\d|section|article)>/gi, "\n");
    h = h.replace(/<[^>]+>/g, " ");
    var t = document.createElement("textarea"); t.innerHTML = h; h = t.value;
    return h.split(/\r?\n/).map(function (l) { return l.replace(/\s+/g, " ").trim(); }).filter(Boolean);
  }

  // ---------------- rozpoznanie rezerwacji ----------------
  var MIESIACE = { sty: 1, lut: 2, mar: 3, kwi: 4, maj: 5, cze: 6, lip: 7, sie: 8, wrz: 9, "paź": 10, paz: 10, lis: 11, gru: 12 };
  var RE_DATA_SRC = "(\\d{1,2})\\s+(sty|lut|mar|kwi|maj|cze|lip|sie|wrz|paź|paz|lis|gru)[a-ząćęłńóśźż]*\\.?\\s+(\\d{4})";
  var RE_DATA = new RegExp(RE_DATA_SRC, "iu");
  var NAGLOWKI = ["ID obiektu", "Nazwa obiektu", "Imię i nazwisko gościa", "Zameldowanie", "Zameldowanie ↓", "Wyjazd", "Status", "Łączna opłata", "Prowizja i opłaty", "Numer rezerwacji", "Zarezerwowano dnia"];
  var NAGL_MALE = NAGLOWKI.map(function (x) { return x.toLowerCase(); });
  var RE_ID = /^(\d{6,9})(?![\p{L}\p{N}_])(.*)$/u;
  var RE_OSOBY = /\d+\s+(doros|dzie)/i;
  var RE_STRONY = /^\d+\s*[-–]\s*\d+\s+z\s+\d+/i;
  function naglowek(l) { return NAGL_MALE.indexOf(l.toLowerCase()) >= 0; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function daty(t) {
    var w = [], m, re = new RegExp(RE_DATA_SRC, "giu");
    while ((m = re.exec(t))) w.push(m[3] + "-" + pad(MIESIACE[m[2].toLowerCase()]) + "-" + pad(parseInt(m[1], 10)));
    return w;
  }
  function rekordyProste(linie) {
    var wynik = [], biez = null, m;
    linie.forEach(function (l) {
      if ((m = RE_ID.exec(l))) {
        if (biez) wynik.push(biez);
        biez = { id: m[1], linie: [] };
        var r = m[2].trim(); if (r) biez.linie.push(r);
      } else if (biez) biez.linie.push(l);
    });
    if (biez) wynik.push(biez);
    return wynik;
  }
  function polacz(b, a) { return { id: b.id, linie: b.linie.concat(a.linie, b.nr ? [b.nr] : []) }; }

  function rekordy(linie, ctx) {
    ctx.ostrzezenia = []; ctx.uklad = "";
    var czyste = linie.filter(function (l) { return !naglowek(l) && !RE_STRONY.test(l); });
    var iId = -1, iOs = -1;
    for (var i = 0; i < czyste.length; i++) {
      if (iId < 0 && RE_ID.test(czyste[i])) iId = i;
      if (iOs < 0 && RE_OSOBY.test(czyste[i])) iOs = i;
    }
    if (iId < 0) return [];
    if (iOs < 0 || iId < iOs) { ctx.uklad = "zwykły"; return rekordyProste(czyste); }

    var kawA = [], kawB = [], biez = null, m;
    czyste.forEach(function (l) {
      if ((m = RE_ID.exec(l))) {
        biez = { typ: "B", id: m[1], linie: [], nr: "" };
        var r = m[2].trim(); if (r) biez.linie.push(r);
        kawB.push(biez); return;
      }
      if (RE_OSOBY.test(l) && !(biez && biez.typ === "A" && !RE_DATA.test(biez.linie.join(" ")))) {
        biez = { typ: "A", linie: [l] }; kawA.push(biez); return;
      }
      if (!biez) return;
      if (biez.typ === "B") {
        if (biez.nr) return;
        if (/^\d{10,12}$/.test(l)) biez.nr = l; else biez.linie.push(l);
      } else biez.linie.push(l);
    });
    var widziane = {}, unikB = [];
    kawB.forEach(function (b) { if (b.nr) { if (widziane[b.nr]) return; widziane[b.nr] = true; } unikB.push(b); });
    ctx.uklad = "dzielony (kawałki A: " + kawA.length + ", kawałki B: " + kawB.length + ", bez powtórzeń: " + unikB.length + ")";

    if (kawA.length === kawB.length) {
      var para = {}, wynik = [], sprzeczne = 0;
      for (var j = 0; j < kawA.length; j++) {
        var tA = kawA[j].linie.join("|"), nr = kawB[j].nr;
        if (nr && Object.prototype.hasOwnProperty.call(para, nr)) { if (para[nr] !== tA) sprzeczne++; continue; }
        if (nr) para[nr] = tA;
        wynik.push(polacz(kawB[j], kawA[j]));
      }
      if (sprzeczne === 0) { ctx.uklad += ", łączenie: wiersze powtórzone"; return wynik; }
      ctx.ostrzezenia.push("łączenie po kolejności dało sprzeczności (" + sprzeczne + "); próbuję inaczej");
    }
    if (kawA.length === unikB.length) {
      ctx.uklad += ", łączenie: kolumna powtórzona";
      return kawA.map(function (a, k) { return polacz(unikB[k], a); });
    }
    ctx.ostrzezenia.push("części wierszy się nie zgadzają: A " + kawA.length + ", B " + kawB.length + ", B bez powtórzeń " + unikB.length + "; nie łączę, żeby nie pomylić rezerwacji");
    return [];
  }

  function trimZnaki(s) { return s.replace(/^[ ,|]+|[ ,|]+$/g, ""); }
  function rezerwacja(rek, nr) {
    var linie = rek.linie, calosc = linie.join(" | "), ciagly = linie.join(" "), d = daty(ciagly), m;
    var dor = 0, dz = 0, wiek = [];
    if ((m = ciagly.match(/(\d+)\s+doros/i))) dor = parseInt(m[1], 10);
    if ((m = ciagly.match(/(\d+)\s+dzie/i))) dz = parseInt(m[1], 10);
    if ((m = ciagly.match(/wiek:\s*([^)]*)\)/i))) wiek = (m[1].match(/\d+/g) || []).map(Number);
    var gosc = "";
    for (var i = 0; i < linie.length; i++) {
      if ((m = linie[i].match(/^(.*?)(\d+)\s+(doros|dzie)/i))) {
        var przed = trimZnaki(m[1]);
        if (przed) gosc = przed; else if (i > 0) gosc = linie[i - 1];
        break;
      }
    }
    var status = "do sprawdzenia";
    if (/Odwo[lł]an/i.test(calosc)) status = "anulowana";
    else if (/(^|\|\s*)OK(\s|\||$)/i.test(calosc)) status = "aktywna";
    var numer = (m = calosc.match(/(?<![\d,.])(\d{10,12})(?![\d,.])/)) ? m[1] : "";
    return {
      id_rezerwacji: numer || ("BEZ-NUMERU-" + nr), id_lokalu: rek.id, gosc: gosc,
      liczba_osob: dor + dz, dorosli: dor, dzieci: dz, wiek_dzieci: wiek,
      przyjazd: d[0] || "", wyjazd: d[1] || "", data_rezerwacji: d[2] || "",
      godzina_przyjazdu: "", transport_lotnisko: "", ankieta: "niewysłana", ses: "do zgłoszenia",
      info_wyslane: "nie", uwagi: "", telefon: "", jezyk: "", status: status
    };
  }

  // rodzaj pozycji BEZ treści (bezpieczna diagnostyka)
  function rodzaj(l) {
    var slowa = function () { return l.split(/\s+/).length; };
    var i = NAGL_MALE.indexOf(l.toLowerCase());
    if (i >= 0) return "[" + NAGLOWKI[i] + "]";
    if (/^\d{6,9}$/.test(l)) return "ID";
    if (RE_ID.test(l)) return "ID+tekst(" + slowa() + ")";
    if (/^\d{10,12}$/.test(l)) return "NR";
    if (RE_STRONY.test(l)) return "STRONICOWANIE";
    if (/(?<!\d)\d{10,12}(?!\d)/.test(l)) return "tekst+NR(" + slowa() + ")";
    if (/(?<!\d)\d{6,9}(?!\d)/.test(l) && !/€/.test(l)) return "tekst+ID?(" + slowa() + ")";
    if (RE_DATA.test(l)) return "DATA";
    if (RE_OSOBY.test(l)) return "OSOBY";
    if (/^(OK|Odwo)/i.test(l)) return "STATUS";
    if (/€|EUR/i.test(l)) return "KWOTA";
    if (/^\d/.test(l)) return "liczba";
    return "tekst(" + slowa() + ")";
  }

  // ---------------- całość ----------------
  async function czytaj(dane, nazwa, znaneId, opcje) {
    var u8 = dane instanceof Uint8Array ? dane : new Uint8Array(dane);
    var st = {}, ctx = { ostrzezenia: [], uklad: "" }, linie, rek, sposob, diag = [];
    var czyPdf = /\.pdf$/i.test(nazwa || "") || bajtyNaTekst(u8.subarray(0, 5)) === "%PDF-";
    var obiekty = null, linieKom = null, stKom = null, ostrzKom = [], ukladKom = "", pozycjeOpis = "", szkieletTekst = "";
    function dobre(r) { return r.filter(function (x) { return daty(x.linie.join(" ")).length >= 2; }).length; }
    bledyRozpakowania = 0;
    if (czyPdf) {
      obiekty = await wczytajObiektyPdf(bajtyNaTekst(u8), st);
      linie = bezNaglowkow(tekstPdf(obiekty, "komorki", st));
      stKom = Object.assign({}, st);
      rek = rekordy(linie, ctx); sposob = "komórki";
      if (opcje && opcje.tryb === "pozycje") rek = [];
      if (!rek.length) {
        linieKom = linie; ukladKom = ctx.uklad;
        ostrzKom = ctx.ostrzezenia.map(function (o) { return "(komórki) " + o; });
        linie = bezNaglowkow(tekstPdf(obiekty, "linie", st));
        rek = rekordy(linie, ctx); sposob = "linie";
        if (opcje && opcje.tryb === "pozycje") rek = [];
      }
      // Gdy większość rozpoznanych rezerwacji nie ma dat (np. każde słowo zapisane osobno),
      // próbujemy złożyć tabelę według położenia słów na stronie i bierzemy lepszy wynik.
      if (dobre(rek) * 2 <= rek.length || !rek.length) {
        var ctxP = { ostrzezenia: [], uklad: "" }, stP = {};
        var linieP = bezNaglowkow(ukladStron(tekstPdf(obiekty, "pozycje", stP), ctxP));
        var rekP = rekordy(linieP, ctxP);
        szkieletTekst = (ctxP.szkielet || []).join("\n");
        pozycjeOpis = "pozycje: nagłówek " + (ctxP.pozycjeInfo && ctxP.pozycjeInfo.naglowek ? "tak" : "nie") + ", kolumny " + (ctxP.pozycjeInfo ? ctxP.pozycjeInfo.kolumny : 0) +
          ", wiersze " + (ctxP.pozycjeInfo ? ctxP.pozycjeInfo.wiersze : 0) + ", rezerwacje " + rekP.length + ", z datami " + dobre(rekP) +
          (ctxP.ostrzezenia.length ? " (" + ctxP.ostrzezenia.join("; ") + ")" : "");
        if (dobre(rekP) > dobre(rek)) {
          if (!linieKom) { linieKom = linie; ukladKom = ctx.uklad; }
          linie = linieP; rek = rekP; ctx = ctxP; sposob = "pozycje";
        }
      }
    } else {
      linie = czytajHtmlLinie(new TextDecoder("utf-8").decode(u8));
      rek = rekordy(linie, ctx); sposob = "html";
    }

    // bezpieczna diagnostyka (bez treści)
    var naglowekPliku = bajtyNaTekst(u8.subarray(0, 8)).replace(/[^\x20-\x7e]/g, "?");
    var rozszerzenie = ((nazwa || "").match(/\.([A-Za-z0-9]{1,6})$/) || ["", "brak"])[1].toLowerCase();
    diag.push("plik: rozszerzenie " + rozszerzenie + ", rozmiar " + Math.round(u8.length / 1024) + " KB, początek: " + naglowekPliku + ", odczytany jako " + (czyPdf ? "PDF" : "HTML/tekst"));
    if (czyPdf && obiekty) {
      var calyPdf = bajtyNaTekst(u8.subarray(0, Math.min(u8.length, 4000000)));
      diag.push("PDF: obiekty " + obiekty.size + ", szyfrowany: " + (/\/Encrypt\b/.test(calyPdf) ? "TAK" : "nie") +
        ", strumienie obiektów: " + (/\/Type\s*\/ObjStm/.test(calyPdf) ? "tak" : "nie") +
        ", czcionki Type0: " + ((calyPdf.match(/\/Subtype\s*\/Type0/g) || []).length) +
        ", mapy ToUnicode: " + ((calyPdf.match(/\/ToUnicode/g) || []).length) +
        ", strumienie spakowane: " + ((calyPdf.match(/\/FlateDecode/g) || []).length) + ", nieudane rozpakowania: " + bledyRozpakowania +
        ", inne filtry: " + ((calyPdf.match(/\/(LZWDecode|ASCII85Decode|ASCIIHexDecode|RunLengthDecode|DCTDecode|JBIG2Decode|JPXDecode)/g) || []).filter(function (x, i, a) { return a.indexOf(x) === i; }).join("/") || "brak"));
    }
    if (czyPdf) {
      diag.push("program PDF: " + (st.producent || "?"));
      if (stKom.strona1) diag.push("strona 1: " + stKom.strona1);
      diag.push("strony: " + stKom.strony + ", strumienie: " + stKom.tresci + ", warstwy: " + stKom.warstwy + ", polecenia tekstu: " + stKom.tekst);
      diag.push("znaki: " + stKom.znaki + ", bez mapy: " + stKom.bezMapy + ", czcionki: " + stKom.czcionki);
    }
    if (ukladKom) diag.push("(komórki) układ: " + ukladKom);
    ostrzKom.forEach(function (o) { diag.push("Uwaga: " + o); });
    if (pozycjeOpis) diag.push(pozycjeOpis);
    diag.push("sposób: " + sposob + (ctx.uklad ? ", układ: " + ctx.uklad : ""));
    ctx.ostrzezenia.forEach(function (o) { diag.push("Uwaga: " + o); });
    diag.push("pozycje: " + linie.length + (linieKom ? " (komórki: " + linieKom.length + ")" : ""));
    if (linieKom) diag.push("rodzaje (komórki): " + linieKom.slice(0, 60).map(rodzaj).join(" · "));
    diag.push("rodzaje" + (linieKom ? " (linie)" : "") + ": " + linie.slice(0, 80).map(rodzaj).join(" · "));
    var zeSzkieletem = function (t) {
      return t + (szkieletTekst ? "\nSZKIELET STRON (słowa spoza słownika Bookinga = x, cyfry = 9, ‖ = odstęp kolumn):\n" + szkieletTekst : "");
    };

    var lista = rek.map(function (r, i) { return rezerwacja(r, i + 1); });
    var unik = new Map();
    lista.forEach(function (r) { unik.set(r.id_rezerwacji, r); });
    lista = Array.from(unik.values());

    var wynik = { ok: false, rezerwacje: [], sposob: sposob, uklad: ctx.uklad, ostrzezenia: ostrzKom.concat(ctx.ostrzezenia), problemy: {}, komunikat: "", diagnostyka: diag.join("\n") };
    if (!lista.length) { wynik.komunikat = "Nie rozpoznałem żadnej rezerwacji. Dane NIE zostały zmienione."; wynik.diagnostyka = zeSzkieletem(wynik.diagnostyka); return wynik; }

    var znane = znaneId && znaneId.length ? new Set(znaneId) : null;
    var p = {
      bezDat: lista.filter(function (r) { return !r.przyjazd || !r.wyjazd; }).length,
      bezOsob: lista.filter(function (r) { return r.liczba_osob === 0; }).length,
      bezGoscia: lista.filter(function (r) { return !r.gosc; }).length,
      bezNumeru: lista.filter(function (r) { return /^BEZ-NUMERU-/.test(r.id_rezerwacji); }).length,
      spozaListy: znane ? lista.filter(function (r) { return !znane.has(r.id_lokalu); }).length : 0,
      aktywne: lista.filter(function (r) { return r.status === "aktywna"; }).length,
      anulowane: lista.filter(function (r) { return r.status === "anulowana"; }).length,
      inny: lista.filter(function (r) { return r.status === "do sprawdzenia"; }).length
    };
    wynik.problemy = p;
    if (p.bezDat * 2 >= lista.length) {
      wynik.komunikat = "Rozpoznałem " + lista.length + " rezerwacji, ale " + p.bezDat + " z nich nie ma dat. Odczyt jest niepewny. Dane NIE zostały zmienione.";
      wynik.diagnostyka = zeSzkieletem(wynik.diagnostyka);
      return wynik;
    }
    wynik.ok = true;
    wynik.rezerwacje = lista;
    wynik.komunikat = "Wczytano rezerwacji: " + lista.length + " (aktywne: " + p.aktywne + ", anulowane: " + p.anulowane + (p.inny ? ", inny status: " + p.inny : "") + ")";
    return wynik;
  }

  return {
    czytaj: czytaj, rodzaj: rodzaj,
    // wspólny czytnik obiektów PDF (używa go też ses.js do odczytu wypełnionej karty)
    obiektyPdf: async function (dane) { var st = {}; return wczytajObiektyPdf(bajtyNaTekst(dane instanceof Uint8Array ? dane : new Uint8Array(dane)), st); },
    // do testów na wymyślonych plikach: surowe pozycje tekstu
    _pozycje: async function (dane) { var st = {}; return tekstPdf(await wczytajObiektyPdf(bajtyNaTekst(new Uint8Array(dane)), st), "pozycje", st); },
    _uklad: function (poz) { var c = { ostrzezenia: [], uklad: "" }; var l = ukladStron(poz, c); return { linie: l, szkielet: c.szkielet }; }
  };
})();
