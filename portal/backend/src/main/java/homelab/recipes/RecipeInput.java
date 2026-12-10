package homelab.recipes;

import java.math.BigDecimal;
import java.util.List;
import java.util.Set;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Body of create and update. Only title, category and servings are required, so a recipe can be saved as
 * a draft and completed later.
 *
 * @param version the version the client edited, required for updates, ignored on create
 */
public record RecipeInput(
        Long version,
        @NotBlank @Size(max = 120) String title,
        @NotNull Category category,
        @Min(1) @Max(100) int servings,
        @Min(1) @Max(10_000) Integer durationMinutes,
        @Min(0) @Max(10_000) Integer kcalPerServing,
        @Min(0) @Max(1_000) Integer proteinPerServing,
        @Min(0) @Max(1_000) Integer fatPerServing,
        @Min(0) @Max(1_000) Integer carbsPerServing,
        Set<@NotNull RecipeTag> tags,
        @Size(max = 20) List<@Valid @NotNull Group> ingredientGroups,
        @Size(max = 50) List<@NotBlank @Size(max = 1000) String> steps,
        @Size(max = 20) List<@NotBlank @Size(max = 500) String> notes) {

    public RecipeInput {
        tags = tags == null ? Set.of() : Set.copyOf(tags);
        ingredientGroups = ingredientGroups == null ? List.of() : List.copyOf(ingredientGroups);
        steps = steps == null ? List.of() : List.copyOf(steps);
        notes = notes == null ? List.of() : List.copyOf(notes);
    }

    /**
     * @param name empty for the main list without a heading
     */
    public record Group(
            @Size(max = 60) String name,
            @NotNull @Size(min = 1, max = 60) List<@Valid @NotNull Line> ingredients) {
    }

    /**
     * @param amount    empty for "nach Bedarf", e.g. salt and pepper
     * @param amountMax upper end of a range ("1 bis 2 Zehen")
     * @param scalable  false keeps the amount when the servings change (a pinch of salt), defaults to true
     * @param pantry    usually at home, unticked when added to the shopping list
     * @param shopCategory aisle for the shopping list, empty means "Sonstiges"
     */
    public record Line(
            @DecimalMin("0") @Digits(integer = 8, fraction = 2) BigDecimal amount,
            @DecimalMin("0") @Digits(integer = 8, fraction = 2) BigDecimal amountMax,
            Unit unit,
            @NotBlank @Size(max = 120) String name,
            @Size(max = 120) String note,
            Boolean scalable,
            Boolean pantry,
            ShopCategory shopCategory) {

        public Line {
            scalable = scalable == null || scalable;
            pantry = pantry != null && pantry;
        }

        @AssertTrue(message = "amount and unit go together")
        public boolean isUnitConsistent() {
            return (amount == null) == (unit == null);
        }

        @AssertTrue(message = "amountMax needs an amount and must not be below it")
        public boolean isRangeValid() {
            return amountMax == null || (amount != null && amountMax.compareTo(amount) >= 0);
        }
    }

    static String blankToNull(final String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
