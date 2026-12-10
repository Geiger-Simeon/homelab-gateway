package homelab.recipes;

import java.io.IOException;
import java.io.InputStream;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
import java.util.List;

import org.flywaydb.core.api.MigrationVersion;
import org.flywaydb.core.api.migration.Context;
import org.flywaydb.core.api.migration.JavaMigration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Fills the empty recipe book once with the recipes from {@code recipes/seed.json}. Flyway runs it a
 * single time after V1_1, so changing the file later doesn't touch an existing database; edits after
 * that happen in the app. Spring Boot hands every JavaMigration bean to Flyway.
 */
@Component
public class RecipeSeedMigration implements JavaMigration {

    static final String SEED = "recipes/seed.json";

    @Override
    public MigrationVersion getVersion() {
        return MigrationVersion.fromVersion("1.2");
    }

    @Override
    public String getDescription() {
        return "seed recipes";
    }

    @Override
    public Integer getChecksum() {
        return null;
    }

    @Override
    public boolean canExecuteInTransaction() {
        return true;
    }

    @Override
    public void migrate(final Context context) throws Exception {
        final Connection c = context.getConnection();
        for (final RecipeInput recipe : read()) {
            insert(c, recipe);
        }
    }

    static List<RecipeInput> read() throws IOException {
        try (InputStream in = new ClassPathResource(SEED).getInputStream()) {
            return JsonMapper.builder().build().readValue(in, new TypeReference<List<RecipeInput>>() {
            });
        }
    }

    private static void insert(final Connection c, final RecipeInput r) throws SQLException {
        final long id;
        try (PreparedStatement ps = c.prepareStatement("""
                INSERT INTO recipe (version, title, category, servings, duration_minutes, kcal_per_serving,
                                    protein_per_serving, fat_per_serving, carbs_per_serving)
                VALUES (0, ?, ?, ?, ?, ?, ?, ?, ?)""", Statement.RETURN_GENERATED_KEYS)) {
            ps.setString(1, r.title());
            ps.setString(2, r.category().name());
            ps.setInt(3, r.servings());
            setInt(ps, 4, r.durationMinutes());
            setInt(ps, 5, r.kcalPerServing());
            setInt(ps, 6, r.proteinPerServing());
            setInt(ps, 7, r.fatPerServing());
            setInt(ps, 8, r.carbsPerServing());
            ps.executeUpdate();
            try (ResultSet keys = ps.getGeneratedKeys()) {
                keys.next();
                id = keys.getLong(1);
            }
        }

        try (PreparedStatement ps = c.prepareStatement("INSERT INTO recipe_tag (recipe_id, tag) VALUES (?, ?)")) {
            for (final RecipeTag tag : r.tags()) {
                ps.setLong(1, id);
                ps.setString(2, tag.name());
                ps.executeUpdate();
            }
        }

        try (PreparedStatement ps = c.prepareStatement("""
                INSERT INTO recipe_ingredient (recipe_id, sort_order, group_name, amount, amount_max, unit, name,
                                               note, scalable, pantry, shop_category)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""")) {
            int order = 0;
            for (final RecipeInput.Group group : r.ingredientGroups()) {
                for (final RecipeInput.Line line : group.ingredients()) {
                    ps.setLong(1, id);
                    ps.setInt(2, order++);
                    ps.setString(3, RecipeInput.blankToNull(group.name()));
                    ps.setBigDecimal(4, line.amount());
                    ps.setBigDecimal(5, line.amountMax());
                    ps.setString(6, line.unit() == null ? null : line.unit().name());
                    ps.setString(7, line.name());
                    ps.setString(8, RecipeInput.blankToNull(line.note()));
                    ps.setBoolean(9, line.scalable());
                    ps.setBoolean(10, line.pantry());
                    ps.setString(11, line.shopCategory() == null ? null : line.shopCategory().name());
                    ps.executeUpdate();
                }
            }
        }

        insertLines(c, "INSERT INTO recipe_step (recipe_id, sort_order, instruction) VALUES (?, ?, ?)", id, r.steps());
        insertLines(c, "INSERT INTO recipe_note (recipe_id, sort_order, note) VALUES (?, ?, ?)", id, r.notes());
    }

    private static void insertLines(final Connection c, final String sql, final long id, final List<String> lines)
            throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            for (int i = 0; i < lines.size(); i++) {
                ps.setLong(1, id);
                ps.setInt(2, i);
                ps.setString(3, lines.get(i));
                ps.executeUpdate();
            }
        }
    }

    private static void setInt(final PreparedStatement ps, final int index, final Integer value) throws SQLException {
        if (value == null) {
            ps.setNull(index, Types.INTEGER);
        } else {
            ps.setInt(index, value);
        }
    }
}
