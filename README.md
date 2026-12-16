# Netto

Przelicznik VAT do codziennego użytku: jedna kwota albo szkic kilku pozycji. Z netto robi brutto, z brutto wyciąga netto i podatek, a na końcu zbiera sumę według stawek — tak jak na fakturze.

Działa w przeglądarce, bez konta i bez internetu. Szkic zostaje tylko w `localStorage` na tym urządzeniu.

**Wersja live:** [https://piolunson.github.io/2026-12-16-netto/](https://piolunson.github.io/2026-12-16-netto/)

## Jak działa

1. Wpisz kwotę i zaznacz, czy jest netto, czy brutto.
2. Wybierz stawkę: 23%, 8%, 5%, 0% albo zwolnienie (zw.).
3. Wynik pokazuje netto, VAT i brutto, zaokrąglone do 1 grosza (połowa w górę).
4. W szkicu dodaj pozycje: nazwa, ilość, cena jednostkowa, stawka. Ceny są w trybie wybranym u góry.
5. Tabela sumuje każdą stawkę osobno. Zestawienie można skopiować.
6. „Jaka to stawka?” liczy efektywny procent z pary netto + brutto i podpowiada najbliższą stawkę.

Przykład: 100,00 zł netto przy 23% to 23,00 zł VAT i 123,00 zł brutto. 100,00 zł brutto przy 23% to 81,30 zł netto i 18,70 zł VAT.

To pomocniczy kalkulator, nie porada podatkowa. Wybór stawki należy do osoby wystawiającej dokument.

## API

Brak. Aplikacja nie wysyła żadnych zapytań.

## Pliki

- `index.html` — treść
- `style.css` — wygląd, jasny i ciemny według `prefers-color-scheme`
- `script.js` — obliczenia i zapis szkicu

## Licencja

MIT
