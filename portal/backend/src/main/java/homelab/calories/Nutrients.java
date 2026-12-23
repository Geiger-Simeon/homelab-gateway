package homelab.calories;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

/**
 * Nutrients per 100 g or per portion, null means unknown (not zero).
 */
@Embeddable
public record Nutrients(
        Double kcal,
        Double protein,
        Double fat,
        Double carbs,
        Double sugar,
        Double fiber,
        Double salt,
        @Column(name = "saturated_fat") Double saturatedFat) {

    public static final Nutrients EMPTY = new Nutrients(null, null, null, null, null, null, null, null);

    /**
     * Values for an amount: grams for foods (values per 100 g), portions for recipes.
     */
    public Nutrients times(final double factor) {
        return new Nutrients(mul(kcal, factor), mul(protein, factor), mul(fat, factor), mul(carbs, factor),
                mul(sugar, factor), mul(fiber, factor), mul(salt, factor), mul(saturatedFat, factor));
    }

    /**
     * Sum where unknown counts as zero; the caller tracks how many entries had no kcal.
     */
    public Nutrients plus(final Nutrients o) {
        return new Nutrients(add(kcal, o.kcal), add(protein, o.protein), add(fat, o.fat), add(carbs, o.carbs),
                add(sugar, o.sugar), add(fiber, o.fiber), add(salt, o.salt), add(saturatedFat, o.saturatedFat));
    }

    public Nutrients rounded() {
        return new Nutrients(round(kcal), round(protein), round(fat), round(carbs), round(sugar), round(fiber),
                round(salt), round(saturatedFat));
    }

    private static Double mul(final Double v, final double f) {
        return v == null ? null : v * f;
    }

    private static Double add(final Double a, final Double b) {
        if (a == null && b == null) {
            return null;
        }
        return (a == null ? 0 : a) + (b == null ? 0 : b);
    }

    private static Double round(final Double v) {
        return v == null ? null : Math.round(v * 10) / 10.0;
    }
}
