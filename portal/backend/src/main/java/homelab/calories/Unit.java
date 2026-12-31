package homelab.calories;

/**
 * GRAM: nutrients are per 100 g, PORTION: per portion (recipes).
 */
public enum Unit {
    GRAM, PORTION;

    double factor(final double amount) {
        return this == GRAM ? amount / 100 : amount;
    }
}
