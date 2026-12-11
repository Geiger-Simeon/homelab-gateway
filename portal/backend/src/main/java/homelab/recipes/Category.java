package homelab.recipes;

/**
 * Exactly one per recipe. Fixed list, so a recipe can't end up in an ad-hoc category like "Backen".
 */
public enum Category {
    FRUEHSTUECK("Frühstück"),
    HAUPTGERICHT("Hauptgericht"),
    SNACK("Snack"),
    DESSERT("Dessert");

    private final String label;

    Category(final String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
