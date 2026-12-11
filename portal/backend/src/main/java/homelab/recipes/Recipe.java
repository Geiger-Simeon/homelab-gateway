package homelab.recipes;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * One recipe of the shared recipe book. Nutrition values are per serving, amounts are for {@code servings}.
 */
@Entity
@Table(name = "recipe")
public class Recipe {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    // optimistic locking: two tabs saving the same recipe get a 409 instead of overwriting each other
    @Version
    @Column(nullable = false)
    private long version;

    @Column(nullable = false, length = 120)
    private String title;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false, length = 20)
    private Category category;

    @Column(nullable = false)
    private int servings;

    @Column(name = "duration_minutes")
    private Integer durationMinutes;

    @Column(name = "kcal_per_serving")
    private Integer kcalPerServing;

    @Column(name = "protein_per_serving")
    private Integer proteinPerServing;

    @Column(name = "fat_per_serving")
    private Integer fatPerServing;

    @Column(name = "carbs_per_serving")
    private Integer carbsPerServing;

    // bumped by RecipePhotos on every upload, null without photo; also busts the browser cache
    @Column(name = "photo_version", insertable = false, updatable = false)
    private Integer photoVersion;

    @ElementCollection
    @CollectionTable(name = "recipe_tag", joinColumns = @JoinColumn(name = "recipe_id"))
    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "tag", nullable = false, length = 20)
    private Set<RecipeTag> tags = EnumSet.noneOf(RecipeTag.class);

    @ElementCollection
    @CollectionTable(name = "recipe_ingredient", joinColumns = @JoinColumn(name = "recipe_id"))
    @OrderColumn(name = "sort_order")
    private List<Ingredient> ingredients = new ArrayList<>();

    @ElementCollection
    @CollectionTable(name = "recipe_step", joinColumns = @JoinColumn(name = "recipe_id"))
    @OrderColumn(name = "sort_order")
    @Column(name = "instruction", nullable = false, length = 1000)
    private List<String> steps = new ArrayList<>();

    @ElementCollection
    @CollectionTable(name = "recipe_note", joinColumns = @JoinColumn(name = "recipe_id"))
    @OrderColumn(name = "sort_order")
    @Column(name = "note", nullable = false, length = 500)
    private List<String> notes = new ArrayList<>();

    public Long id() {
        return id;
    }

    public long version() {
        return version;
    }

    public String title() {
        return title;
    }

    public Category category() {
        return category;
    }

    public int servings() {
        return servings;
    }

    public Integer durationMinutes() {
        return durationMinutes;
    }

    public Integer kcalPerServing() {
        return kcalPerServing;
    }

    public Integer proteinPerServing() {
        return proteinPerServing;
    }

    public Integer fatPerServing() {
        return fatPerServing;
    }

    public Integer carbsPerServing() {
        return carbsPerServing;
    }

    /**
     * @return null without a photo, a deleted photo leaves a negative version behind
     */
    public Integer photoVersion() {
        return photoVersion == null || photoVersion <= 0 ? null : photoVersion;
    }

    public Set<RecipeTag> tags() {
        return tags;
    }

    public List<Ingredient> ingredients() {
        return ingredients;
    }

    public List<String> steps() {
        return steps;
    }

    public List<String> notes() {
        return notes;
    }

    /**
     * Replaces every field the user can edit. The collections are cleared and refilled, so Hibernate
     * keeps tracking the same instances.
     */
    void apply(final RecipeInput in) {
        title = in.title().strip();
        category = in.category();
        servings = in.servings();
        durationMinutes = in.durationMinutes();
        kcalPerServing = in.kcalPerServing();
        proteinPerServing = in.proteinPerServing();
        fatPerServing = in.fatPerServing();
        carbsPerServing = in.carbsPerServing();

        tags.clear();
        tags.addAll(in.tags());

        ingredients.clear();
        for (final RecipeInput.Group group : in.ingredientGroups()) {
            final String groupName = RecipeInput.blankToNull(group.name());
            for (final RecipeInput.Line line : group.ingredients()) {
                ingredients.add(new Ingredient(groupName, line.amount(), line.amountMax(), line.unit(),
                        line.name().strip(), RecipeInput.blankToNull(line.note()), line.scalable(), line.pantry(),
                        line.shopCategory()));
            }
        }

        steps.clear();
        in.steps().stream().map(String::strip).forEach(steps::add);

        notes.clear();
        in.notes().stream().map(String::strip).forEach(notes::add);
    }
}
