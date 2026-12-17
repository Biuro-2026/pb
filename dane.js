// REZERWACJE TESTOWE (wymyślone). Prawdziwych danych gości tu nie wpisujemy.
// Źródło: dane-testowe/rezerwacje-testowe.csv. To jest ręczna kopia.
// Apartamenty są w lokale.js; id_lokalu = ID obiektu na Booking.com.
// liczba_osob = dorosli + dzieci; wiek_dzieci = wiek każdego dziecka (z Bookinga). data_rezerwacji = „Zarezerwowano dnia” z Bookinga.
// Telefony są celowo nieprawdziwe (+000 ...), żeby nic nie trafiło do obcej osoby.

var REZERWACJE = [
  { id_rezerwacji: "T-1001", id_lokalu: "17136147", gosc: "Gość Testowy 01", liczba_osob: 3, dorosli: 2, dzieci: 1, wiek_dzieci: [7], przyjazd: "2026-12-17", wyjazd: "2026-12-21", data_rezerwacji: "2026-11-02", godzina_przyjazdu: "18:00", transport_lotnisko: "tak", ankieta: "wypełniona",  ses: "zgłoszone",    info_wyslane: "tak", uwagi: "",                        telefon: "+000 000 000 001", jezyk: "en", status: "aktywna" },
  { id_rezerwacji: "T-1002", id_lokalu: "15673370", gosc: "Gość Testowy 02", liczba_osob: 2, dorosli: 2, dzieci: 0, przyjazd: "2026-12-18", wyjazd: "2026-12-20", data_rezerwacji: "2026-12-01", godzina_przyjazdu: "",      transport_lotnisko: "nie", ankieta: "wysłana",     ses: "do zgłoszenia", info_wyslane: "nie", uwagi: "pyta o parking",          telefon: "+000 000 000 002", jezyk: "es", status: "aktywna" },
  { id_rezerwacji: "T-1003", id_lokalu: "14754070", gosc: "Gość Testowy 03", liczba_osob: 5, dorosli: 3, dzieci: 2, wiek_dzieci: [4, 9], przyjazd: "2026-12-19", wyjazd: "2026-12-26", data_rezerwacji: "2026-10-15", godzina_przyjazdu: "14:30", transport_lotnisko: "tak", ankieta: "niewysłana",  ses: "do zgłoszenia", info_wyslane: "nie", uwagi: "przyjazd przed check-in", telefon: "+000 000 000 003", jezyk: "pl", status: "aktywna" },
  { id_rezerwacji: "T-1004", id_lokalu: "17136147", gosc: "Gość Testowy 04", liczba_osob: 4, dorosli: 4, dzieci: 0, przyjazd: "2026-12-22", wyjazd: "2026-12-29", data_rezerwacji: "2026-12-10", godzina_przyjazdu: "",      transport_lotnisko: "nie", ankieta: "niewysłana",  ses: "do zgłoszenia", info_wyslane: "nie", uwagi: "",                        telefon: "",                 jezyk: "de", status: "aktywna" },
  { id_rezerwacji: "T-1005", id_lokalu: "15673370", gosc: "Gość Testowy 05", liczba_osob: 1, dorosli: 1, dzieci: 0, przyjazd: "2027-01-02", wyjazd: "2027-01-05", data_rezerwacji: "2026-12-05", godzina_przyjazdu: "",      transport_lotnisko: "nie", ankieta: "niewysłana",  ses: "do zgłoszenia", info_wyslane: "nie", uwagi: "rezerwacja anulowana",    telefon: "+000 000 000 005", jezyk: "en", status: "anulowana" }
];
