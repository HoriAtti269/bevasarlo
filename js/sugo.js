// Súgó szövegek – egy helyen: ebből épül a teljes Súgó oldal és minden „?” gomb ablaka.
// Szabály: nincs benne előre megírt példa (tételnév, alkalom, áruház stb.), csak leírás.
// Új súgópont: új kulcs ide + a FEJEZETEK megfelelő listájába, a felületen pedig sugoGomb('kulcs').

export const SUGO = {
  // ---- Első lépések ----
  belepes: {
    cim: 'Belépés',
    szoveg: `<p>Koppints a <b>Belépés Google fiókkal</b> gombra, és válaszd ki azt a Gmail-fiókot, amelyet az admin felvett az appba.</p>
      <p>Belépni csak a családi engedélylistán szereplő fiókokkal lehet.</p>`
  },
  telepites: {
    cim: 'Telepítés a telefonra',
    szoveg: `<p><b>iPhone:</b> nyisd meg az appot Safariban vagy Chrome-ban, koppints a <b>Megosztás</b> gombra (négyzet, felfelé mutató nyíllal), majd válaszd a <b>Főképernyőhöz adás</b> pontot.</p>
      <p><b>Android:</b> Chrome-ban koppints a jobb felső <b>⋮</b> menüre, majd az <b>Alkalmazás telepítése</b> vagy a <b>Hozzáadás a kezdőképernyőhöz</b> pontra.</p>
      <p>Az ikonról indított app külön jegyzi meg a belépést, ezért ott egyszer újra be kell lépni.</p>`
  },
  offline: {
    cim: 'Térerő nélkül',
    szoveg: `<p>Az app net nélkül is működik. Ilyenkor a fejlécben az <b>Offline</b> felirat látszik.</p>
      <p>Amit közben felírsz vagy kipipálsz, az elmentődik a telefonon, és a net visszatértével automatikusan bekerül a közös listába.</p>`
  },

  // ---- Listák ----
  listak: {
    cim: 'A listák menüje',
    szoveg: `<p>Telefonon a bal felső <b>☰</b> gombbal nyílik meg, gépen mindig látszik bal oldalt.</p>
      <ul><li><b>Saját listák</b>: amiket te hoztál létre.</li>
      <li><b>Megosztva velem</b>: amiket más osztott meg veled.</li>
      <li><b>Archív</b>: a lezárt listák, ezeket csak nézni lehet.</li></ul>
      <p>A két emberkés jel azt mutatja, hogy a lista meg van osztva.</p>`
  },
  'uj-lista': {
    cim: 'Új lista',
    szoveg: `<p>Add meg a lista nevét, és koppints a <b>Létrehozás</b> gombra.</p>
      <p>Az új listát először csak te látod. Megosztani a lista <b>Beállítások</b> gombja alatt, a <b>Tagok</b> résznél lehet.</p>`
  },
  'lista-nev': {
    cim: 'Lista neve',
    szoveg: `<p>A lista neve, ahogy a menüben és a lista tetején látszik. Csak a tulajdonos módosíthatja.</p>`
  },
  tagok: {
    cim: 'Tagok és szerepek',
    szoveg: `<p>A tulajdonos itt oszthatja meg a listát a család tagjaival: kiválasztja a nevet és a szerepet, majd <b>Hozzáadás</b>, végül <b>Mentés</b>.</p>
      <ul><li><b>Tulajdonos</b>: aki a listát létrehozta. Mindent megtehet: megosztás, beállítások, lezárás, törlés.</li>
      <li><b>Szerkesztő</b>: tételt vehet fel, módosíthat, törölhet és kipipálhat.</li>
      <li><b>Olvasó</b>: csak nézheti a listát.</li></ul>
      <p>Egy tag szerepe később is átállítható, az <b>×</b> gombbal pedig kivehető a listából.</p>`
  },
  'kilepes-lista': {
    cim: 'Kilépés ebből a listából',
    szoveg: `<p>Ha egy veled megosztott listára már nincs szükséged, ezzel kiveheted magad belőle. A lista a többieknél megmarad.</p>
      <p>Visszakerülni csak úgy lehet, ha a tulajdonos újra hozzáad.</p>`
  },

  // ---- Tételek ----
  gyors: {
    cim: 'Gyors felvétel',
    szoveg: `<p>Írd be a tétel nevét a lista alján lévő mezőbe, és nyomj <b>Entert</b> (telefonon: Kész / Ugrás).</p>
      <p>Gépelés közben a <b>Korábban felvetted:</b> sor azokat a tételeket ajánlja fel, amelyeket <b>te</b> írtál fel korábban. Egy koppintással újra felkerülnek, a korábbi mennyiséggel, kategóriával és áruházzal együtt. A mások által felírt tételeket itt nem látod.</p>
      <p>A mező melletti kerek <b>+</b> gomb a részletes felvételt nyitja meg.</p>`
  },
  tetel: {
    cim: 'Tétel felvétele és szerkesztése',
    szoveg: `<p>Új tételhez koppints a kerek <b>+</b> gombra, meglévőhöz pedig a tétel nevére. Csak a név kötelező, a többi mező kitöltése nem kötelező.</p>
      <p>A <b>Törlés</b> gombbal a tétel kivehető a listáról. A tétel alján látszik, ki vette fel és mikor.</p>`
  },
  import: {
    cim: 'Importálás fájlból',
    szoveg: `<p>Kész listát olvashatsz be Excel (.xlsx), Word (.docx) vagy CSV fájlból. A lista tetején koppints az <b>Importálás</b> gombra, majd a <b>Fájl kiválasztása</b> gombra. Telefonon a Fájlok, az iCloud vagy a Drive felől is választhatsz.</p>
      <p>Az előnézetben látod, mi kerül fel. A hibás sorok pirossal jelennek meg, ezeket nem lehet felvenni, előbb a fájlban kell kijavítani őket. Amit nem kérsz, abból vedd ki a pipát.</p>
      <p>Az <b>… tétel felvétele</b> gomb a kijelölt sorokat a te nevedre veszi fel a listára.</p>`
  },
  'import-sablon': {
    cim: 'A fájl felépítése',
    szoveg: `<p><b>Excel és CSV:</b> az első sorba kerülnek a fejlécek, alá soronként a tételek. A felismert fejlécek: Név, Mennyiség, Mértékegység, Kategória, Áruház, Alkalom, Megjegyzés, Link, Ár. Csak a Név kötelező, az oszlopok sorrendje tetszőleges, a többi oszlopot az app kihagyja.</p>
      <p>Excelből mindig az a munkalap kerül beolvasásra, amelyik mentéskor ki volt választva.</p>
      <p><b>Sütemény-táblázat:</b> ha a munkalapon a sütemények soronként, a hozzávalók oszloponként szerepelnek, alattuk egy <b>Összesen</b> sorral, az app hozzávalónként az Összesen sor mennyiségét veszi fel. A mértékegységet a fejléc alatti <b>mértékegység</b> sorból olvassa, ahol nincs megadva, ott darabnak veszi. Ha az Összesen sor eltér a sütemények összegétől, figyelmeztet. Az <b>Egyéb</b> felirat alatti sorok külön tételként kerülnek fel.</p>
      <p><b>Word:</b> ha a dokumentumban ugyanilyen fejlécű táblázat van, azt olvassa be. Ha nincs táblázat, minden nem üres sor egy tétel lesz (lásd: Szabad szöveges Word lista).</p>
      <p>A legegyszerűbb a letölthető <b>Excel</b> vagy <b>Word</b> sablont kitölteni. A régi .xls és .doc fájlt előbb mentsd el .xlsx vagy .docx formában.</p>`
  },
  'import-kategoria': {
    cim: 'Ismeretlen kategória a fájlban',
    szoveg: `<p>Ha a fájlban olyan kategória szerepel, ami még nincs meg, itt dönthetsz róla. <b>Új közös kategória</b>: létrejön, és a család minden tagja látja. <b>Kategória nélkül</b>: a tétel kategória nélkül kerül fel.</p>
      <p>Az app a meglévő kategóriákat a nevük alapján ismeri fel, a kis- és nagybetű nem számít.</p>`
  },
  'import-word': {
    cim: 'Szabad szöveges Word lista',
    szoveg: `<p>Táblázat nélküli Word fájlnál minden nem üres sor egy tétel. Az üres sorok blokkokra bontják a listát: egy blokk pipájával az egész blokk egyszerre kijelölhető vagy kivehető.</p>
      <p><b>Mennyiség felismerése a sor elején:</b> ha be van kapcsolva, a sor elején álló számot és mértékegységet az app mennyiségnek veszi. Konyhai mértéket (evőkanál, kávéskanál, csipet és hasonló) nem vesz mennyiségnek, azt a megjegyzésbe írja. Ha a sorban több szám van, vagy tól–ig érték, a sort változatlanul hagyja névnek. Kikapcsolva minden sor szó szerint névként kerül fel.</p>
      <p>A csak mennyiségből álló sort az app a következő sorral egy tételbe vonja, a zárójelben álló sort pedig az előző tétel megjegyzéséhez fűzi.</p>
      <p>A nagyon hosszú sorok narancs jelzést kapnak, és alapból nincsenek kijelölve.</p>`
  },
  'import-alkalom': {
    cim: 'Alkalom mindegyikhez',
    szoveg: `<p>Ha kitöltöd, minden felvett tétel ezt az alkalmat kapja, kivéve azokat, amelyeknek a fájlban már van saját alkalma. Gépeléskor az app a korábban használt alkalmaidat ajánlja fel. Üresen hagyva nem változtat semmin.</p>`
  },
  // ---- Táblázatok ----
  tablazatok: {
    cim: 'Táblázatok',
    szoveg: `<p>Minden listához tartozhat egy vagy több táblázat, amit úgy lehet kitölteni, mint egy Excel-táblázatot. A lista tetején a <b>Táblázatok</b> gomb mutatja a meglévőket, itt lehet újat is létrehozni.</p>
      <p>A táblázatot ugyanazok látják és szerkeszthetik, akik a listát. Minden változás azonnal mentődik, és a többiek is rögtön látják.</p>
      <p>A táblázatban lévő tételek csak akkor kerülnek fel a listára, amikor a <b>Felvétel a listára</b> gombot megnyomod.</p>`
  },
  'tablazat-szerkesztes': {
    cim: 'A táblázat kezelése',
    szoveg: `<ul><li><b>Kattintás</b> egy cellára, aztán <b>gépelés</b>: a cella új tartalma.</li>
      <li><b>Enter</b>: mentés, és lépés lefelé. <b>Tab</b>: mentés, és lépés jobbra. <b>Nyilak</b>: mozgás.</li>
      <li><b>F2</b> vagy <b>dupla kattintás</b>: a cella javítása a meglévő szöveg megtartásával. <b>Esc</b>: a javítás elvetése.</li>
      <li><b>Delete</b>: a kijelölt cellák törlése.</li>
      <li><b>Shift + nyilak</b> vagy <b>egérhúzás</b>: több cella kijelölése. A sor számára vagy az oszlop fejlécére kattintva az egész sor vagy oszlop kijelölődik.</li>
      <li><b>Ctrl+C</b>, <b>Ctrl+X</b>, <b>Ctrl+V</b>: másolás, kivágás, beillesztés. Excelből és Google Táblázatokból is lehet egyszerre több cellát bemásolni.</li>
      <li><b>Ctrl+Z</b>: visszavonás, <b>Ctrl+Y</b>: újra.</li></ul>
      <p>Mac gépen a Ctrl helyett a Cmd billentyű működik. A <b>Sor beszúrása</b> a kijelölt sor fölé szúr be, a <b>Sor törlése</b> a kijelölt sorokat törli. Telefonon a kijelölt cellára még egyszer koppintva lehet írni.</p>`
  },
  'tablazat-suti': {
    cim: 'Sütis táblázat',
    szoveg: `<p>A <b>Lista-táblázat</b> soronként egy tételt tartalmaz, kötött oszlopokkal (név, mennyiség, mértékegység, áruház, kategória, alkalom, megjegyzés).</p>
      <p>A <b>Sütis táblázat</b> felső részében az első sorba a hozzávalók kerülnek, alá a mértékegységük, a további sorokba pedig a sütemények, mindegyik mellé a szükséges mennyiségek. Az <b>Összesen</b> sort az app maga számolja hozzávalónként, ezt nem kell kitölteni.</p>
      <p>Ahol nincs mértékegység, ott darabnak veszi. A narancs cella nem szám, ezt az összesítés kihagyja. Az <b>Oszlop beszúrása</b> és <b>Oszlop törlése</b> gombbal hozzávaló vehető fel vagy törölhető.</p>`
  },
  'tablazat-egyeb': {
    cim: 'Egyéb – amit még venni kell',
    szoveg: `<p>A sütis táblázat alsó része egy egyszerű lista: soronként egy tétel, mellette a mennyiség, hogy <b>hol</b> kell megvenni, és megjegyzés.</p>
      <p>A mennyiséghez írhatsz számot (ez darab lesz) vagy számot mértékegységgel. Ha nem szám, a megjegyzésbe kerül. Excelből vagy Google Táblázatokból több sort egyszerre is be lehet ide másolni.</p>`
  },
  'tablazat-felvetel': {
    cim: 'Felvétel a listára',
    szoveg: `<p>A gomb előnézetet nyit a táblázat tételeivel, ugyanúgy, mint a fájlból importálás. Amit nem kérsz, abból vedd ki a pipát.</p>
      <p>Sütis táblázatnál hozzávalónként az Összesen mennyiség kerül fel, a megjegyzésbe pedig az, hogy melyik süteménybe mennyi kell. Az Egyéb rész tételei külön blokkban látszanak.</p>
      <p>A már felvett sorokat a táblázat <b>✓</b> jellel mutatja. A következő felvételnél ezek nincsenek kijelölve. Ha egy felvett sor azóta módosult, <b>✎</b> jelet kap, és az előnézetben kijelölve, a korábbi értékkel együtt jelenik meg.</p>`
  },
  'tablazat-excel': {
    cim: 'Excel betöltése és letöltése',
    szoveg: `<p><b>Betöltés Excelből:</b> egy .xlsx fájlból új táblázat készül. Az app azt a munkalapot olvassa, amelyik mentéskor ki volt választva. Ha a munkalapon sütemény-táblázat van Összesen sorral, sütis táblázat lesz belőle, egyébként a fejlécek neve alapján lista-táblázat.</p>
      <p><b>Letöltés .xlsx:</b> a táblázat Excel-fájlként letölthető. A sütis táblázatban az Összesen sor képletként kerül bele.</p>`
  },
  'tablazat-masolat': {
    cim: 'Táblázat másolása',
    szoveg: `<p>A táblázatról másolat készíthető ugyanahhoz vagy egy másik nyitott listához. Lezárt listán lévő táblázatról is lehet másolatot készíteni.</p>
      <p><b>Mennyiségek nélkül</b> bejelölve a sorok és az oszlopok megmaradnak, csak a mennyiségek ürülnek ki. Így egy korábbi táblázatból új kezdhető.</p>`
  },
  nev: {
    cim: 'Név',
    szoveg: `<p>A tétel neve. Gépeléskor az app felajánlja azokat a neveket, amelyeket te írtál már fel.</p>
      <p>Az összevonás csak a pontosan egyező neveket kezeli egy tételként, a kis- és nagybetű, illetve a fölösleges szóközök nem számítanak.</p>`
  },
  mennyiseg: {
    cim: 'Mennyiség és mértékegység',
    szoveg: `<p>A <b>Mennyiség</b> egy szám (tizedesvesszővel is írható), a <b>Mértékegység</b> szabadon beírható szöveg.</p>
      <p>Összevonáskor az azonos mértékegységű mennyiségek összeadódnak. A különbözőek egymás mellett látszanak, az app nem vált át egyik mértékegységről a másikra.</p>`
  },
  kategoria: {
    cim: 'Kategória',
    szoveg: `<p>Ez szerint csoportosul a lista, ha kategória szerint rendezed.</p>
      <p>Az <b>+ Új közös kategória…</b> pont új kategóriát hoz létre, amit utána a család minden tagja lát és használhat. A <b>Csak ezen a listán</b> csoportban a lista saját kategóriái vannak.</p>
      <p>A közös kategóriák sorrendjét és törlését az admin kezeli.</p>`
  },
  aruhaz: {
    cim: 'Áruház',
    szoveg: `<p>Hol érdemes megvenni. Erre lehet szűrni, és a <b>Bolt-mód</b> ez szerint csoportosít.</p>
      <p>Gépeléskor az app felajánlja azokat az áruházakat, amelyeket te írtál már be.</p>`
  },
  alkalom: {
    cim: 'Alkalom',
    szoveg: `<p>Mire kell a tétel. Erre lehet szűrni, így egy listán belül külön látszik, mi kell egy-egy alkalomra.</p>
      <p>Gépeléskor az app felajánlja azokat az alkalmakat, amelyeket te írtál már be.</p>`
  },
  ar: {
    cim: 'Ár (Ft)',
    szoveg: `<p>A tétel ára forintban. Csak akkor látszik, ha a lista beállításaiban be van kapcsolva az <b>Ár + összesítő</b>.</p>
      <p>A lista alján megjelenik a még megveendő tételek összege és a teljes összeg.</p>`
  },
  megjegyzes: {
    cim: 'Megjegyzés',
    szoveg: `<p>Bármilyen kiegészítés a tételhez, ami segít a vásárlásnál. A listán a tétel neve alatt látszik.</p>`
  },
  link: {
    cim: 'Link',
    szoveg: `<p>Egy webcím a tételhez, például egy webshop termékoldala. Mentés után a tétel ablakában a <b>Link megnyitása ↗</b> felirattal nyitható meg.</p>`
  },
  kep: {
    cim: 'Fotó / kép',
    szoveg: `<p>Fotó a termékről, ha fontos, hogy pontosan melyik kell. Telefonon közvetlenül le is fényképezheted.</p>
      <p>Az app a képet feltöltés előtt kicsinyíti. A listán egy kis kép látszik, koppintásra megnyílik a nagyobb. A <b>Kép törlése</b> gombbal eltávolítható.</p>
      <p>A lista lezárásakor a nagy képek törlődnek, a kis képek megmaradnak.</p>`
  },
  megveve: {
    cim: 'Megvéve',
    szoveg: `<p>A tétel előtti kis négyzettel jelölheted, hogy megvetted. A tétel ekkor átkerül a <b>Megvett</b> fülre, és látszik rajta, ki és mikor vette meg.</p>
      <p>Ha tévedésből pipáltad ki, vedd ki a pipát a Megvett fülön.</p>`
  },
  fulek: {
    cim: 'Megveendő, Megvett, Összes',
    szoveg: `<ul><li><b>Megveendő</b>: ami még kell.</li><li><b>Megvett</b>: amit már kipipáltak.</li><li><b>Összes</b>: minden tétel.</li></ul>
      <p>A szám a fül mellett a tételek darabszáma.</p>`
  },

  // ---- Nézet ----
  szures: {
    cim: 'Szűrés',
    szoveg: `<p>Kategóriára, áruházra vagy alkalomra szűrhetsz, ilyenkor csak a kiválasztott tételek látszanak. A bekapcsolt szűrő zöld kerettel látszik.</p>
      <p>A <b>… nélkül</b> pont azokat mutatja, amelyeknél az adott mező üres. A <b>Szűrők törlése</b> gombbal újra minden látszik.</p>
      <p>A szűrő csak a te képernyődön hat, a többiekén nem.</p>`
  },
  rendezes: {
    cim: 'Rendezés',
    szoveg: `<ul><li><b>Kategória</b>: kategóriánként csoportosít, az admin által beállított sorrendben.</li>
      <li><b>Név</b>: ábécérendben.</li><li><b>Áruház</b>: áruházanként csoportosít.</li>
      <li><b>Dátum</b>: a felvétel ideje szerint.</li></ul>`
  },
  osszevonas: {
    cim: 'Azonos nevű tételek összevonása',
    szoveg: `<p>Ha többen is felírták ugyanazt, egy sorban látszik, a mennyiségek összeadva. A sorra koppintva lenyitható, ki mit írt fel külön.</p>
      <p>Csak a pontosan egyező nevek vonódnak össze. A közös sor pipája az összes ilyen tételt egyszerre pipálja ki.</p>
      <p>Bekapcsolni a lista tulajdonosa tudja a <b>Beállítások</b> alatt, és ez a lista minden tagjára érvényes.</p>`
  },
  arak: {
    cim: 'Ár + összesítő',
    szoveg: `<p>Bekapcsolva a tételekhez ár írható, a lista alján pedig látszik a még megveendő tételek összege és a teljes összeg.</p>
      <p>Bekapcsolni a lista tulajdonosa tudja a <b>Beállítások</b> alatt.</p>`
  },
  boltmod: {
    cim: 'Bolt-mód',
    szoveg: `<p>Vásárláshoz készült nézet: a még megveendő tételek áruházanként, nagy betűvel látszanak, és a kijelző nem sötétedik el.</p>
      <p>Amit kipipálsz, az áthúzva a helyén marad, hogy lásd, mi van már a kosárban. A beállított szűrők itt is érvényesek.</p>
      <p>A <b>Kilépés</b> gombbal jössz vissza a listához.</p>`
  },

  // ---- Lista beállításai ----
  'hasznalt-kat': {
    cim: 'Közös kategóriák ezen a listán',
    szoveg: `<p>Itt szűkítheted, hogy ezen a listán mely közös kategóriák jelenjenek meg a tétel szerkesztésekor.</p>
      <p>Ha egy sincs bejelölve, mind látszik.</p>`
  },
  'sajat-kat': {
    cim: 'Saját kategóriák',
    szoveg: `<p>Olyan kategóriák, amelyek csak ezen a listán léteznek, a többi listán nem jelennek meg.</p>
      <p>A tétel szerkesztésekor a <b>Csak ezen a listán</b> csoportban választhatók.</p>`
  },
  lezaras: {
    cim: 'Lezárás és újranyitás',
    szoveg: `<p>A lezárt lista az <b>Archív</b> csoportba kerül, és ezután csak nézni lehet. A nagy képek törlődnek, a kis képek megmaradnak.</p>
      <p>Az <b>Újranyitás</b> gombbal a tulajdonos bármikor visszaállíthatja szerkeszthetőre. A törölt nagy képek nem jönnek vissza.</p>`
  },
  torles: {
    cim: 'Lista törlése',
    szoveg: `<p>A listát és minden tételét véglegesen törli, mindenkinél. Ez nem vonható vissza.</p>
      <p>Ha csak el akarod tenni, inkább zárd le.</p>`
  },

  // ---- Admin ----
  feherlista: {
    cim: 'Fehérlista',
    szoveg: `<p>Csak az itt szereplő Google-fiókokkal lehet belépni. Új tagot a név és a Gmail-cím megadásával, majd a <b>Felvétel</b> gombbal vehetsz fel.</p>
      <p>Az <b>Eltávolítás</b> után az illető nem tud többé belépni. Saját magadat nem tudod eltávolítani.</p>
      <p>Az admin sem látja azokat a listákat, amelyeket nem osztottak meg vele.</p>`
  },
  'admin-kat': {
    cim: 'Közös kategóriák kezelése',
    szoveg: `<p>Közös kategóriát bárki felvehet a tétel szerkesztésekor. Itt állíthatod be a sorrendjüket a nyilakkal, és itt törölheted őket.</p>
      <p>A kategória szerinti rendezés ezt a sorrendet követi.</p>`
  },
  export: {
    cim: 'Mentés (Export JSON)',
    szoveg: `<p>Letölt egy fájlt az általad látható listákkal és tételekkel, a kategóriákkal és a fehérlistával, a nagy képek nélkül.</p>
      <p>Arra jó, hogy ha valami elveszne, vissza lehessen keresni.</p>`
  },

  // ---- Ha valami nem megy ----
  nincsjog: {
    cim: 'Nincs hozzáférésed',
    szoveg: `<p>Olyan Google-fiókkal léptél be, amely nincs rajta a családi engedélylistán. Koppints a <b>Kijelentkezés / másik fiók</b> gombra, és válaszd a jó fiókot.</p>
      <p>Ha így sem megy, kérd meg az admint, hogy vegyen fel.</p>`
  },
  gond: {
    cim: 'Ha valami nem megy',
    szoveg: `<ul><li><b>Nem frissül a lista:</b> nézd meg, látszik-e fent az <b>Offline</b> felirat. Ha igen, nincs net, és a változások később mennek be.</li>
      <li><b>Nem tudok felírni:</b> lehet, hogy olvasóként osztották meg veled a listát, vagy a lista le van zárva. A lista neve alatt látszik, melyik a helyzet.</li>
      <li><b>Bármi más:</b> készíts képernyőképet, és küldd el az adminnak.</li></ul>`
  }
};

// A teljes Súgó oldal fejezetei, ebben a sorrendben. Az admin fejezet csak az adminnak látszik.
export const FEJEZETEK = [
  { cim: 'Első lépések', kulcsok: ['belepes', 'telepites', 'offline'] },
  { cim: 'Listák', kulcsok: ['listak', 'uj-lista', 'tagok', 'kilepes-lista'] },
  { cim: 'Tételek', kulcsok: ['gyors', 'tetel', 'import', 'import-sablon', 'import-word', 'import-alkalom', 'import-kategoria', 'nev', 'mennyiseg', 'kategoria', 'aruhaz', 'alkalom', 'ar', 'megjegyzes', 'link', 'kep', 'megveve', 'fulek'] },
  { cim: 'Táblázatok', kulcsok: ['tablazatok', 'tablazat-szerkesztes', 'tablazat-suti', 'tablazat-egyeb', 'tablazat-felvetel', 'tablazat-excel', 'tablazat-masolat'] },
  { cim: 'Nézet és vásárlás', kulcsok: ['szures', 'rendezes', 'osszevonas', 'arak', 'boltmod'] },
  { cim: 'Lista beállításai', kulcsok: ['lista-nev', 'hasznalt-kat', 'sajat-kat', 'lezaras', 'torles'] },
  { cim: 'Admin', kulcsok: ['feherlista', 'admin-kat', 'export'], admin: true },
  { cim: 'Ha valami nem megy', kulcsok: ['nincsjog', 'gond'] }
];
