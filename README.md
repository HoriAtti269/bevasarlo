# Családi bevásárló

Családi bevásárlólista webapp. GitHub Pages-ről fut, a háttér Firebase (Google-belépés + Firestore), ingyenes Spark csomagon.
Telefonra telepíthető, térerő nélkül is működik.

**Cím:** https://horiatti269.github.io/bevasarlo/

## Mit tud

- Belépés Google fiókkal, csak a fehérlistán szereplőknek (admin oldalon kezelhető).
- Bárki több listát hozhat létre; listánként tulajdonos / szerkesztő / olvasó szerep. A meg nem osztott lista mindenki más elől rejtett, az admin elől is.
- Tétel: név, mennyiség + mértékegység, kategória, áruház, alkalom, link, kép, megjegyzés, ár (ha a listán be van kapcsolva), ki vette fel és mikor, ki vette meg és mikor.
- Fülek: Megveendő / Megvett / Összes. Szűrés kategóriára, áruházra, alkalomra. Rendezés kategória, név, áruház, dátum szerint.
- Azonos nevű tételek összevonása (listánként kapcsolható): kis/nagybetű és szóköz nem számít, az azonos mértékegységet összeadja (átváltás nincs: kg ≠ dkg).
- Közös családi kategóriák (üresen indul, bárki bővítheti, törölni és sorrendezni csak az admin tud) + listánként saját kategóriák + listánként kiválasztható közös kategóriák.
- Gyakori tételek: csak a saját korábbi bejegyzéseidből ajánl. Előre megírt példa sehol nincs.
- Bolt-mód: áruház szerint csoportosít, nagy pipák, a kijelző nem sötétül el.
- Képek: a telefon kb. 800 px-re tömöríti; lezáráskor a nagy kép törlődik, a kis kép marad.
- Lista lezárása: archív, csak olvasható, a tulajdonos újranyithatja.
- Admin: fehérlista, kategóriák, Export JSON mentés.

## Fájlok

| Fájl | Mire való |
| --- | --- |
| `index.html`, `css/style.css` | az oldal váza és kinézete |
| `js/app.js` | a program |
| `js/fb.js`, `js/config.js` | Firebase kapcsolat és a projekt azonosítói (nyilvánosak, nem jelszó) |
| `js/seged.js`, `js/kepek.js` | segédfüggvények, képtömörítés |
| `firestore.rules` | a jogosultsági szabályok – ezeket a Firebase konzolba kell bemásolni |
| `sw.js`, `manifest.webmanifest`, `icons/` | telepíthetőség és offline működés |
| `teszt/`, `package.json`, `firebase.json` | csak a fejlesztői tesztekhez kellenek, az app enélkül fut |

## Új verzió kiadása

Ha a kód változik, a `sw.js` elején a `VERZIO` számát növelni kell (pl. `bevasarlo-v2`), különben a telefonok a régi változatot tartják meg.

## Tesztek (fejlesztőknek)

Node.js + Java kell hozzá, valamint `npm i -D firebase firebase-tools @firebase/rules-unit-testing playwright`.

- `npm run teszt:seged` – a segédfüggvények (összesítés stb.)
- `npm run teszt:szabalyok` – a jogosultsági szabályok, Firebase emulátorral
- `npm run teszt:app` – a teljes app böngészőben, emulátorral
