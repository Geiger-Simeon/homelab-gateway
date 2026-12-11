package homelab.recipes;

/**
 * Optional properties on top of the category, any number per recipe. Fixed list like the categories.
 */
public enum RecipeTag {
    EINFRIERBAR("Einfrierbar"),
    KALT("Kalt"),
    VEGETARISCH("Vegetarisch");

    private final String label;

    RecipeTag(final String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
