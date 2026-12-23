package homelab.recipes;

/**
 * Aisle of an ingredient, groups the shopping list. The order is the order on the list.
 */
public enum ShopCategory {
    OBST_GEMUESE("Obst & Gemüse"),
    BROT("Brot & Backwaren"),
    FLEISCH("Fleisch & Wurst"),
    KUEHLREGAL("Kühlregal"),
    TROCKEN("Nudeln, Reis & Co."),
    KONSERVEN("Konserven"),
    BACKZUTATEN("Backzutaten"),
    GEWUERZE("Öl, Saucen & Gewürze");

    private final String label;

    ShopCategory(final String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
