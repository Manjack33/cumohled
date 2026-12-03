<p align="center">
  <img src="src-tauri/icons/icon.svg" width="112" alt="Ikona Čumahleď">
</p>

<h1 align="center">Čumahleď</h1>

<p align="center">
  <a href="README.md">English</a> · <b>Česky</b>
</p>

<p align="center">
  <b>Tvoje filmy. Nastavené správně, samy.</b><br>
  Bezplatná knihovna a přehrávač ve stylu Netflixu pro filmy a seriály, které už máš
  na disku nebo NASu — bez serveru, bez účtu a bez bludiště nastavení.
</p>

<p align="center">
  <a href="https://github.com/Manjack33/cumohled/releases/latest"><img src="https://img.shields.io/github/v/release/Manjack33/cumohled?style=flat&color=ff5a00" alt="Poslední vydání"></a>
  <a href="https://github.com/Manjack33/cumohled/actions/workflows/ci.yml"><img src="https://github.com/Manjack33/cumohled/actions/workflows/ci.yml/badge.svg" alt="Sestavení"></a>
  <a href="docs/PLATFORMS.md"><img src="https://img.shields.io/badge/runs_on-Windows_11_%7C_Linux_%7C_Android_TV-16171D?style=flat" alt="Běží na Windows 11, Linuxu a Android TV"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Manjack33/cumohled?style=flat&color=16171D" alt="Licence: MIT"></a>
</p>

<p align="center">
  <a href="https://github.com/Manjack33/cumohled/releases/latest"><b>Stáhnout</b></a> ·
  <a href="#instalace">Instalace</a> ·
  <a href="docs/FEATURES.md">Co všechno umí</a> ·
  <a href="docs/TROUBLESHOOTING.md#testing-it-and-giving-feedback">Zpětná vazba</a>
</p>

<p align="center">
  <img src="docs/images/home.jpg" width="100%" alt="Home: přes celou šířku pozadí titulu z knihovny a pod ním řady plakátů">
</p>
<p align="center">
  <img src="docs/images/detail.jpg" width="49%" alt="Stránka filmu ve 4K HDR: plakát, popis, hodnocení a odznaky obrazu, zvuku a souboru">
  <img src="docs/images/player.jpg" width="49%" alt="Přehrávač: nahoře název filmu a čas konce, pod obrazem posuvník a ovládání">
</p>

*Čumahleď vychází z projektu [Skrin](https://github.com/basswaves/skrin) verze 0.23
od Basswaves: je to osobní fork s vlastními úpravami. Viz [O tomto forku](#o-tomto-forku).*

> Dokumentace v `docs/` je zatím jen anglicky.

## Přehrává správně

- **Obrazovka se přizpůsobí filmu.** Obnovovací frekvence pro plynulých 24p a
  u HDR filmu zapnuté HDR.
- **Atmos, DTS:X a TrueHD dojdou do receiveru nedotčené**, pokud je receiver umí.
- **Nejdřív se zeptá na tvé vybavení.** Obrazovka, přijímač a zvukové výstupy
  se zeptají, co umějí, a Nastavení u každé volby říká, co přinese a co stojí.
- **Stiskni `i` a ukáže, jak pracuje.** Skutečnou obnovovací frekvenci displeje,
  rytmus snímků, který škálovač běžel a proč, a barevný řetězec od začátku do konce.

  <img src="docs/images/stats.png" width="300" alt="Panel údajů o přehrávání: co umí obrazovka, zdroj, displej a rytmus snímků">

- **Nic si nevymýšlí.** Žádné zvětšování strojovým učením, žádné dopočítávání
  snímků a žádné přednastavené kvality: co je ve filmu, to se zobrazí.
- **Přehrává přes mpv** na Windows a Linuxu a přes vlastní přehrávač Androidu
  (Media3) na Android TV.

## Prochází se jako streamovací aplikace

- **Plakáty, pozadí, herci a náhledy epizod** přijdou samy a uloží se místně,
  takže procházení funguje i bez internetu.
- **Nebo vůbec nic online**: *Keep everything on this computer* (Nastavení →
  Soukromí) páruje názvy na tvém zařízení se seznamem,
  který IMDb zveřejňuje všem, a o knihovně nikam nic neposílá. Nastavení →
  Soukromí vypisuje každou službu, s níž Čumahleď může komunikovat, co jí posílá
  a čím to zastavit.
- **Universa** spojují filmy a seriály do souvisejících světů, zatím s Marvelem,
  a u každého titulu radí, co vidět předtím. Dílo, které ještě nemáš, lze přesto
  otevřít a doplnit plakátem a podrobnostmi.
- **Pokračování ve sledování a další epizoda**, pamatované po souborech.
- **Přeskakuje úvody, shrnutí a závěrečné titulky** podle značek kapitol, podle
  zvuku samotných epizod nebo ze dvou komunitních databází, které si můžeš zapnout.
- **Odznaky říkají, co soubor skutečně obsahuje**: rozlišení, profil Dolby Vision,
  formát HDR, přesný zvukový formát a poměr stran změřený z obrazu.
- **Titulky ve tvém jazyce**, když je zvuk v jiném, a žádné, když není.
- **Myš, klávesnice nebo dálkový ovladač**, s rozložením pro TV, které vyplní
  obrazovku pro pohovku.

## Tvoje soubory zůstanou nedotčené

- **Žádný server.** Jeden program; zavřeš ho a nic neběží.
- **NAS nebo USB disk** fungují stejně snadno jako místní disk; vypnuté sdílení
  se nechá být, nepovažuje se za prázdné.
- **Odmítá hádat.** Shoda, ve které si není jistý, jde s důvodem do fronty ke
  kontrole, místo aby tvému souboru přiřadil špatný film.
- **Nic se nepřesouvá, nepřejmenovává ani nezapisuje** do tvých médií, pokud sám
  nestiskneš volitelný export `.nfo`.
- **Domácí videa a klipy** mají své vlastní místo a nikdy se nepárují; playlisty
  přehrávají filmy, epizody i videa v pořadí, které určíš.

Úplný seznam a důvod, proč Čumahleď existuje vedle VLC, Kodi a Plexu, je v
[Co Čumahleď umí](docs/FEATURES.md).

## Je to pro tebe?

**Ano, pokud** máš vlastní filmy a seriály jako soubory — na PC, na notebooku
zapojeném do televize, na linuxovém PC nebo v Android TV boxu — a chceš, aby
vypadaly a zněly správně, aniž by z toho byl projekt.

**Spíš ne, pokud chceš:**

- **Knihovnu na každé obrazovce v domě nebo na cestách.** Bez serveru se film
  přehraje na zařízení, kde Čumahleď běží.
- **Aplikace streamovacích služeb nebo obchod s doplňky.** Čumahleď přehrává
  soubory, které vlastníš.
- **Ladicí dílnu** se zvětšovači a řetězci shaderů. Čumahleď tato rozhodnutí
  dělá záměrně za tebe.
- **Apple TV, iPhone nebo iPad.** Není v plánu; verze pro Mac možná někdy, bez slibu.

## Instalace

- **Windows 11:** [instalátor](https://github.com/Manjack33/cumohled/releases/latest)
  (nebo ZIP). Windows se jednou zeptá, zda ho spustit: **Další informace → Přesto spustit**.
- **Linux:** `.deb`, `.rpm` nebo složka, x86-64 i ARM —
  `sudo apt install ./cumohled-linux-amd64.deb` nebo `sudo dnf install ./cumohled-linux-x86_64.rpm`.
- **Android TV** (rané vydání): zkopíruj `cumohled-android.apk` do zařízení a otevři ho.

<details>
<summary>Kontrolní součty, odinstalace, HDR na Linuxu, certifikát Androidu a první spuštění</summary>

<br>

- [Instalace Čumahleď](docs/INSTALL.md) — každá platforma podrobně: instalátor a
  ZIP, proč se Windows ptá, kontrola součtu stažení, aktualizace, odinstalace,
  co potřebuje HDR na Linuxu a certifikát, kterým se podepisuje každé vydání pro Android.
- [Nastavení Čumahleď](docs/SETUP.md) — první spuštění, volitelné doplňky
  (ffmpeg, Skiptro, TheIntroDB, IntroDB) a jak Čumahleď čte názvy souborů.
- [Podpora platforem](docs/PLATFORMS.md) — co kde funguje, co bylo vyzkoušeno a
  co verzi pro Android ještě chybí.
- [Sestavení ze zdrojů](CONTRIBUTING.md#building).

</details>

Potom vyber jazyky (aplikace, zvuku, titulků a popisů), řekni, kde máš filmy, a
stiskni **Scan my library**. Čumahleď se zeptá GitHubu na číslo nejnovější verze a
v Nastavení oznámí, že vyšla nová; nikdy sám nic nestahuje ani neinstaluje.

## O tomto forku

Čumahleď je osobní fork projektu [Skrin](https://github.com/basswaves/skrin) od
Basswaves s vlastními úpravami: český překlad a výběr jazyků, karta Universa,
průvodce prvním spuštěním zkrácený na jazyky a složky a odstraněné online služby
(OpenSubtitles, Trakt, SIMKL, TVmaze, Wikidata, Wikipedia, OMDb, winget a import
zhlédnutého z Kodi, Jellyfinu, Emby a Plexu). Původní autor je uveden v
[LICENSE](LICENSE) a [NOTICE.md](NOTICE.md) a licence zůstává MIT. Fork jde vlastní
cestou a změny ze Skrin pravidelně nepřebírá.

Úpravy v tomto forku vznikají s pomocí Clauda, AI asistenta pro programování od
Anthropic. Jak se kód kontroluje:

- **Automatické testy při každé změně.**
- **Skripty spouštějí skutečnou aplikaci a skutečný přehrávač** ve skriptovaných
  relacích, ne jen jednotlivé části izolovaně.
- **Rozhodnutí a nalezené pasti jsou zapsané** ([HISTORY](docs/HISTORY.md),
  [GOTCHAS](docs/GOTCHAS.md)); tyto dokumenty vznikly už v původním projektu.
- **Licence MIT** a všechno je tu k přečtení.

Je to raný projekt, vyzkoušený na malém počtu sestav.

## Data universa Marvel

Předvolba Marvel na kartě Universa
([marvel.json](src/universes/presets/marvel.json)) je sestavená z datové sady
projektu [RedDTG/mcu-flowchart](https://github.com/RedDTG/mcu-flowchart).
Převzaté jsou: seznam titulů a roky vydání, jejich pořadí, rozdělení do universí,
fází a ság včetně názvů a barev a vazby mezi tituly, ze kterých vychází nápověda
„co vidět předtím“. Popisy ani plakáty se nepřebírají; TMDB ID spároval tento
projekt, který také položky doplňuje a upravuje. Předvolby Star Wars a Star Trek
z něj nevycházejí.

## Zpětná vazba

- **Něco nefunguje?** [When something goes wrong](docs/TROUBLESHOOTING.md) říká,
  kde jsou logy; přilož je k [hlášení chyby](https://github.com/Manjack33/cumohled/issues/new?template=bug_report.yml).
- **Vyzkoušel jsi to na svém vybavení?** [Zpráva o zařízení](https://github.com/Manjack33/cumohled/issues/new?template=device_report.yml),
  která říká „funguje“, je stejně užitečná jako ta, která říká „nefunguje“.
- **Nápad?** [Požadavek na funkci](https://github.com/Manjack33/cumohled/issues/new?template=feature_request.yml);
  nejdřív si přečti uzavřená rozhodnutí v [CONTRIBUTING.md](CONTRIBUTING.md).
- **Otázka nebo příběh** patří do [Discussions](https://github.com/Manjack33/cumohled/discussions);
  cokoli zneužitelného do [SECURITY.md](SECURITY.md).

## Dokumentace

Dokumentace je anglicky.

| | |
|---|---|
| [docs/FEATURES.md](docs/FEATURES.md) | Co Čumahleď umí a pro koho je |
| [docs/INSTALL.md](docs/INSTALL.md) · [docs/SETUP.md](docs/SETUP.md) | Instalace, první spuštění, volitelné doplňky, názvy souborů |
| [docs/PLATFORMS.md](docs/PLATFORMS.md) | Co kde funguje a známá omezení |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Logy, hlášení chyb a zpětná vazba |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Jak sestavit, ověřit a odeslat změnu |
| [docs/DESIGN.md](docs/DESIGN.md) · [docs/HISTORY.md](docs/HISTORY.md) | Architektura a proč každé rozhodnutí dopadlo tak, jak dopadlo |
| [docs/GOTCHAS.md](docs/GOTCHAS.md) | Pasti v libmpv, Tauri, SQLite a prostorové navigaci |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Co bude dál, co není v plánu a kde je vítaná pomoc |
| [NOTICE.md](NOTICE.md) · [SECURITY.md](SECURITY.md) | Licence třetích stran; jak nahlásit bezpečnostní problém |

## Licence

[MIT](LICENSE), autorská práva původního autora zůstávají. Čumahleď se linkuje s libmpv, která je LGPL, a vydání pro Windows
obsahuje nezměněné sestavení pod LGPL, které můžeš libovolně vyměnit. Verze pro
Android místo toho používá přehrávač Media3 od Googlu (Apache-2.0). Využívá data
z TMDB, TheIntroDB a IntroDB, každé podle jejich podmínek. Podrobnosti jsou v [NOTICE.md](NOTICE.md).

<img src="public/tmdb.svg" alt="TMDB" height="20"><br>
Tento produkt využívá TMDB a rozhraní TMDB API, ale není jimi podporován ani certifikován.
