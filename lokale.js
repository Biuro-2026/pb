// APARTAMENTY (prawdziwe, aktywne na Booking.com). To nie są dane gości.
// Źródło: raw/apartamenty-booking-2026-12-17.csv (eksport z Booking.com, 17.12.2026).
// Pominięte jako nieaktywne: 7478281 Vistamar, 6138006 Casa Prima.
// id_lokalu = ID obiektu na Booking.com. Rezerwacje wskazują apartament tym numerem.
// Puste pola (miejsca, godziny, konto SES, transport) = do potwierdzenia.

var LOKALE = [
  { id_lokalu: "17136147", nazwa_robocza: "Penthouse Flamenca Village SAMBA",              miejscowosc: "Orihuela Costa" },
  { id_lokalu: "16887419", nazwa_robocza: "Penthouse Flamenca Village MAMBO",              miejscowosc: "Orihuela Costa" },
  { id_lokalu: "15673370", nazwa_robocza: "Apartamento Zenia Star",                        miejscowosc: "Orihuela Costa" },
  { id_lokalu: "14754070", nazwa_robocza: "Apartamento Sea Senses MIRA",                   miejscowosc: "Torrevieja" },
  { id_lokalu: "14751873", nazwa_robocza: "Apartamento Casa del Sol",                      miejscowosc: "Orihuela Costa" },
  { id_lokalu: "14523782", nazwa_robocza: "Apartamento Punta Glea",                        miejscowosc: "Orihuela" },
  { id_lokalu: "14067025", nazwa_robocza: "Apartamento Sea Senses VISTA",                  miejscowosc: "Torrevieja" },
  { id_lokalu: "13728690", nazwa_robocza: "Penthouse Flamenca Village RUMBA",              miejscowosc: "Orihuela Costa" },
  { id_lokalu: "9598035",  nazwa_robocza: "Apartamento La Recoleta",                       miejscowosc: "Torrevieja" },
  { id_lokalu: "9026107",  nazwa_robocza: "Apartamento La Entrada",                        miejscowosc: "Punta Prima - Torrevieja" },
  { id_lokalu: "8987739",  nazwa_robocza: "Apartamento Sea Senses",                        miejscowosc: "Torrevieja" },
  { id_lokalu: "8085702",  nazwa_robocza: "Apartamento Azul Beach",                        miejscowosc: "Torrevieja" },
  { id_lokalu: "7518159",  nazwa_robocza: "Apartamento Las Calitas II",                    miejscowosc: "Orihuela Costa, Cabo Roig" },
  { id_lokalu: "7447271",  nazwa_robocza: "Apartamento Las Calitas I",                     miejscowosc: "Orihuela Costa" },
  { id_lokalu: "7338414",  nazwa_robocza: "Apartamento Terrazas de Aguamarina",            miejscowosc: "Orihuela Costa" },
  { id_lokalu: "4856627",  nazwa_robocza: "Apartamento SEA SENSES VICTORIA frente al mar", miejscowosc: "Torrevieja" }
].map(function (l) {
  // Pola do uzupełnienia później (do potwierdzenia):
  l.liczba_miejsc = l.liczba_miejsc || "";
  l.check_in = l.check_in || "";
  l.check_out = l.check_out || "";
  l.konto_ses = l.konto_ses || "";
  l.transport_lotnisko = l.transport_lotnisko || "";
  return l;
});
