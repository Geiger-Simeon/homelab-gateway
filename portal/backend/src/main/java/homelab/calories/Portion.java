package homelab.calories;

import jakarta.persistence.Embeddable;
import jakarta.persistence.Embedded;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

/**
 * What was eaten and how much, with the nutrients per unit. Shared by diary entries and saved meals.
 */
@Embeddable
public record Portion(
        @Enumerated(EnumType.STRING) EntryKind kind,
        String ref,
        String name,
        double amount,
        @Enumerated(EnumType.STRING) Unit unit,
        @Embedded Nutrients nutrients) {

    public Nutrients total() {
        return (nutrients == null ? Nutrients.EMPTY : nutrients).times(unit.factor(amount));
    }

    Portion withAmount(final double newAmount) {
        return new Portion(kind, ref, name, newAmount, unit, nutrients);
    }
}
