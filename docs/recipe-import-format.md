# Recipe import format

"Neues Rezept" → "Aus Dateien importieren" in the recipe book reads `.md` or `.txt` files in this format. One file opens the form with it, nothing is stored until the form is saved, so anything the import got wrong can be fixed there. Several files, or a ZIP with several, are listed in a dialog first (titles that already exist start unticked) and the picked ones are stored from there, without the form. In a ZIP everything except `.md` and `.txt` is ignored; it may hold up to 100 recipes of 100 KB each. The text below the line is meant to be handed to an AI assistant together with a recipe, so it writes the file.

---

Schreib das Rezept als Markdown-Datei in genau diesem Format:

```markdown
# Linsen-Curry

Portionen: 2
Dauer: 35 Min.
kcal: 610
Eiweiß: 28 g
Fett: 20 g
Kohlenhydrate: 70 g
Tags: Vegetarisch, Einfrierbar

## Zutaten
- 200 g rote Linsen, gewaschen
- 1-2 Zehen Knoblauch
- 1 Dose Kokosmilch
- 2 Zwiebeln
- Salz

### Topping
- 2 EL Joghurt

## Zubereitung
1. {2} Zwiebeln und {1-2 Zehen} Knoblauch fein hacken.
2. {200 g} Linsen mit {1 Dose} Kokosmilch 15 Minuten köcheln.
3. Mit Salz abschmecken und mit {2 EL} Joghurt servieren.
```

Regeln:

- Erste Zeile `# Titel`.
- Felder `Portionen`, `Dauer` (z. B. `35 Min.` oder `1 Std. 20 Min.`), `kcal`, `Eiweiß`, `Fett`, `Kohlenhydrate` (alle pro Portion, nur ganze Zahlen), `Tags` (kommagetrennt). Fehlende Werte weglassen, nichts schätzen, was nicht gefragt ist.
- `## Zutaten`: eine Zutat pro Zeile, `- Menge Einheit Name, Zusatz`. Einheiten: g, kg, ml, l, EL, TL, Prise, Stk., Zehe/Zehen, Dose/Dosen, Pck., Bund, Handvoll. Ohne Einheit heißt Stück (`2 Zwiebeln`). Bereiche als `1-2`. Ohne Menge heißt nach Bedarf (`- Salz`). Brüche als `0,5` oder `½`.
- Untergruppen der Zutaten mit `### Name` (z. B. Sauce, Topping), sonst weglassen.
- `## Zubereitung`: nummerierte Schritte. Jede Menge, die im Schritt vorkommt, in geschweiften Klammern mit Einheit wie in der Zutatenliste, z. B. `{200 g} Linsen`. Diese Mengen werden beim Ändern der Portionen mitgerechnet. Zeiten und Temperaturen ohne Klammern.
- `## Hinweise` nur, wenn es wirklich etwas zu beachten gibt, sonst weglassen.
- Keine Quellenangaben, keine Hinweise wie „Nährwerte geschätzt“, keine Kommentare zum Chatverlauf.
