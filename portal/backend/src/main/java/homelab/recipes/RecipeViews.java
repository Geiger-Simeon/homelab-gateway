package homelab.recipes;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;

/**
 * What the API returns. Nutrition values are per serving.
 */
public final class RecipeViews {

    private RecipeViews() {
    }

    /**
     * List entry, also what the calorie counter takes over.
     */
    public record Summary(
            long id,
            String title,
            Category category,
            int servings,
            Integer durationMinutes,
            Integer kcalPerServing,
            Integer proteinPerServing,
            Integer fatPerServing,
            Integer carbsPerServing,
            List<RecipeTag> tags,
            Integer photoVersion) {

        static Summary of(final Recipe r) {
            return new Summary(r.id(), r.title(), r.category(), r.servings(), r.durationMinutes(),
                    r.kcalPerServing(), r.proteinPerServing(), r.fatPerServing(), r.carbsPerServing(),
                    sortedTags(r), r.photoVersion());
        }
    }

    public record Detail(
            long id,
            long version,
            String title,
            Category category,
            int servings,
            Integer durationMinutes,
            Integer kcalPerServing,
            Integer proteinPerServing,
            Integer fatPerServing,
            Integer carbsPerServing,
            List<RecipeTag> tags,
            Integer photoVersion,
            List<Group> ingredientGroups,
            List<String> steps,
            List<String> notes) {

        static Detail of(final Recipe r) {
            return new Detail(r.id(), r.version(), r.title(), r.category(), r.servings(), r.durationMinutes(),
                    r.kcalPerServing(), r.proteinPerServing(), r.fatPerServing(), r.carbsPerServing(),
                    sortedTags(r), r.photoVersion(), groups(r.ingredients()), List.copyOf(r.steps()),
                    List.copyOf(r.notes()));
        }
    }

    public record Group(String name, List<Line> ingredients) {
    }

    public record Line(BigDecimal amount, BigDecimal amountMax, Unit unit, String name, String note,
                       boolean scalable, boolean pantry, ShopCategory shopCategory) {
    }

    public record Option(String id, String label) {
    }

    public record UnitOption(String id, String label, String plural) {
    }

    /**
     * The fixed schema the form offers, so the frontend doesn't keep its own copy of the labels.
     */
    public record Schema(List<Option> categories, List<Option> tags, List<UnitOption> units,
                         List<Option> shopCategories) {

        static Schema current() {
            return new Schema(
                    Arrays.stream(Category.values()).map(c -> new Option(c.name(), c.label())).toList(),
                    Arrays.stream(RecipeTag.values()).map(t -> new Option(t.name(), t.label())).toList(),
                    Arrays.stream(Unit.values())
                            .map(u -> new UnitOption(u.name(), u.label(), u.plural())).toList(),
                    Arrays.stream(ShopCategory.values()).map(c -> new Option(c.name(), c.label())).toList());
        }
    }

    private static List<RecipeTag> sortedTags(final Recipe r) {
        return r.tags().stream().sorted(Comparator.naturalOrder()).toList();
    }

    /**
     * Consecutive lines with the same group name form one group.
     */
    static List<Group> groups(final List<Ingredient> ingredients) {
        final List<Group> groups = new ArrayList<>();
        String current = null;
        List<Line> lines = null;
        for (final Ingredient i : ingredients) {
            if (lines == null || !Objects.equals(current, i.groupName())) {
                current = i.groupName();
                lines = new ArrayList<>();
                groups.add(new Group(current, lines));
            }
            lines.add(new Line(strip(i.amount()), strip(i.amountMax()), i.unit(), i.name(), i.note(), i.scalable(),
                    i.pantry(), i.shopCategory()));
        }
        return groups.stream().map(g -> new Group(g.name(), List.copyOf(g.ingredients()))).toList();
    }

    // 250.00 from DECIMAL(10,2) goes out as 250
    private static BigDecimal strip(final BigDecimal value) {
        return value == null ? null : new BigDecimal(value.stripTrailingZeros().toPlainString());
    }
}
