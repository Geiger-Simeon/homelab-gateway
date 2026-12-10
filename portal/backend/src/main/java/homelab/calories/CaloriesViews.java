package homelab.calories;

import java.time.LocalDate;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

// request and response bodies of the calorie API

record GoalsView(
        @Min(0) @Max(20000) Integer kcal,
        @Min(0) @Max(2000) Integer protein,
        @Min(0) @Max(2000) Integer fat,
        @Min(0) @Max(2000) Integer carbs) {
}

/**
 * A food or recipe the user can pick, values per unit.
 */
record PickView(EntryKind kind, String ref, String name, FoodSource source, String barcode, Unit unit,
                Nutrients nutrients) {

    static PickView of(final Food f) {
        return new PickView(EntryKind.FOOD, String.valueOf(f.getId()), f.getName(), f.getSource(), f.getBarcode(),
                Unit.GRAM, f.getNutrients());
    }

    static PickView of(final Portion p) {
        return new PickView(p.kind(), p.ref(), p.name(), null, null, p.unit(), p.nutrients());
    }
}

record EntryView(long id, Meal meal, EntryKind kind, String ref, String name, double amount, Unit unit,
                 Nutrients perUnit, Nutrients total) {

    static EntryView of(final Entry e) {
        final Portion p = e.portion();
        return new EntryView(e.getId(), e.getMeal(), p.kind(), p.ref(), p.name(), p.amount(), p.unit(),
                p.nutrients(), p.total().rounded());
    }
}

/**
 * @param withoutKcal entries without a kcal value, the total is too low by these
 */
record DayView(LocalDate date, GoalsView goals, Nutrients total, int withoutKcal, List<EntryView> entries) {
}

record DaySummary(LocalDate date, int entries, Double kcal, Double protein) {
}

record TemplateView(long id, String name, Double kcal, List<PickView> items) {

    static TemplateView of(final Template t) {
        Nutrients sum = Nutrients.EMPTY;
        for (final Portion p : t.getItems()) {
            sum = sum.plus(p.total());
        }
        final Double kcal = sum.kcal() == null ? null : (double) Math.round(sum.kcal());
        return new TemplateView(t.getId(), t.getName(), kcal,
                t.getItems().stream().map(TemplateView::item).toList());
    }

    private static PickView item(final Portion p) {
        return new PickView(p.kind(), p.ref(), p.name(), null, null, p.unit(), p.total().rounded());
    }
}

/**
 * New diary entry. FOOD: the server takes name and values from the food. RECIPE: the client sends name and
 * values per portion from the recipe book, they are stored as they are.
 */
record NewEntry(
        @NotNull LocalDate date,
        @NotNull Meal meal,
        @NotNull EntryKind kind,
        @NotBlank @Size(max = 64) String ref,
        @NotNull @Positive @Max(100000) Double amount,
        @Size(max = 200) String name,
        @Valid Nutrients nutrients) {
}

record EntryChange(@NotNull @Positive @Max(100000) Double amount, @NotNull Meal meal) {
}

record FoodInput(
        @NotBlank @Size(max = 200) String name,
        @Pattern(regexp = "\\d{8,14}") String barcode,
        @NotNull @DecimalMin("0") Double kcal,
        @DecimalMin("0") Double protein,
        @DecimalMin("0") Double fat,
        @DecimalMin("0") Double carbs,
        @DecimalMin("0") Double sugar,
        @DecimalMin("0") Double fiber,
        @DecimalMin("0") Double salt,
        @DecimalMin("0") Double saturatedFat) {

    Nutrients nutrients() {
        return new Nutrients(kcal, protein, fat, carbs, sugar, fiber, salt, saturatedFat);
    }
}

record NewTemplate(@NotBlank @Size(max = 60) String name, @NotNull LocalDate date, @NotNull Meal meal) {
}

record ApplyTemplate(@NotNull LocalDate date, @NotNull Meal meal) {
}
