# Jazyky aplikace

Co soubor `*.json` v této složce, to jeden jazyk. Při sestavení se přibalí do
aplikace sám, nikam se nezapisuje.

- `en.json` je zdroj: určuje, jaké texty existují.
- `cs.json` je čeština.

## Přidání jazyka

1. Zkopírujte `en.json` a pojmenujte kopii kódem jazyka, například `de.json`
   nebo `pt-BR.json`.
2. Do `_name` napište název jazyka v tom jazyce (`Deutsch`).
3. Přeložte hodnoty. Klíče (levou stranu) neměňte.

Co v textu zachovat:

- **Zástupné symboly** ve složených závorkách (`{n}`, `{name}`, `{app}`).
  Aplikace za ně dosadí hodnotu. Ve větě je můžete přesunout.
- **Množné číslo** je objekt s tvary podle pravidel jazyka (`zero`, `one`,
  `two`, `few`, `many`, `other`). Čeština potřebuje `one`, `few`, `many` a
  `other`:

  ```json
  "library.fileCount": {
    "one": "{n} soubor",
    "few": "{n} soubory",
    "many": "{n} souboru",
    "other": "{n} souborů"
  }
  ```

Text, který v souboru chybí, se zobrazí anglicky.

## Vlastní jazyk bez sestavení

Hotový soubor stačí vložit do složky `languages` v datové složce aplikace.
Projeví se po restartu.

- Linux: `~/.local/share/com.kinema.app/languages/`
- Windows: `%APPDATA%\com.kinema.app\languages\`

Soubor se stejným kódem jako vestavěný jazyk přepíše jen texty, které obsahuje,
takže jde opravit i jediný překlad. Na Android TV se dá k této složce dostat jen
obtížně.

Soubor, který nejde přečíst (chyba v zápisu, víc než 1 MB, neplatné jméno),
aplikace přeskočí a zapíše to do `app.log`.
