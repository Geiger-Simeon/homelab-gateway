package homelab.recipes;

/**
 * Units an ingredient amount can have. {@code plural} is used by the frontend for amounts above one.
 */
public enum Unit {
    G("g", "g"),
    KG("kg", "kg"),
    ML("ml", "ml"),
    L("l", "l"),
    EL("EL", "EL"),
    TL("TL", "TL"),
    PRISE("Prise", "Prisen"),
    STUECK("Stk.", "Stk."),
    ZEHE("Zehe", "Zehen"),
    DOSE("Dose", "Dosen"),
    PACKUNG("Pck.", "Pck."),
    BUND("Bund", "Bund"),
    HANDVOLL("Handvoll", "Handvoll");

    private final String label;
    private final String plural;

    Unit(final String label, final String plural) {
        this.label = label;
        this.plural = plural;
    }

    public String label() {
        return label;
    }

    public String plural() {
        return plural;
    }
}
