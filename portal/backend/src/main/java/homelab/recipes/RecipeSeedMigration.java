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
 * Fills an empty recipe book with the recipes from {@code recipes/seed.json}. In a database that already has
 * recipes it only refreshes steps and notes of seed recipes nobody has edited yet (same title, version 0),
 * so the amounts in the steps reach existing installations without touching own changes. Runs after V1_4,
 * the seed is written for the current schema. Spring Boot hands every JavaMigration bean to Flyway.
 */
@Component
public class RecipeSeedMigration implements JavaMigration {

    static final String SEED = "recipes/seed.json";

    @Override
    public MigrationVersion getVersion() {
        return MigrationVersion.fromVersion("1.5");
    }

    @Override
    public String getDescription() {
        return "seed or refresh recipes";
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
        final boolean empty;
        try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM recipe")) {
            rs.next();
            empty = rs.getLong(1) == 0;
        }
        for (final RecipeInput recipe : read()) {
            if (empty) {
                insert(c, recipe);
            } else {
                refreshTexts(c, recipe);
            }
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
                INSERT INTO recipe (version, title, servings, duration_minutes, kcal_per_serving,
                                    protein_per_serving, fat_per_serving, carbs_per_serving)
                VALUES (0, ?, ?, ?, ?, ?, ?, ?)""", Statement.RETURN_GENERATED_KEYS)) {
            ps.setString(1, r.title());
            ps.setInt(2, r.servings());
            ps.setObject(3, r.durationMinutes(), Types.INTEGER);
            ps.setObject(4, r.kcalPerServing(), Types.INTEGER);
            ps.setObject(5, r.proteinPerServing(), Types.INTEGER);
            ps.setObject(6, r.fatPerServing(), Types.INTEGER);
            ps.setObject(7, r.carbsPerServing(), Types.INTEGER);
            ps.executeUpdate();
            try (ResultSet keys = ps.getGeneratedKeys()) {
                keys.next();
                id = keys.getLong(1);
            }
        }

        try (PreparedStatement ps = c.prepareStatement("INSERT INTO recipe_tag (recipe_id, tag) VALUES (?, ?)")) {
            for (final String tag : r.tags()) {
                ps.setLong(1, id);
                ps.setString(2, tag);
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

        insertTexts(c, id, r);
    }

    private static void refreshTexts(final Connection c, final RecipeInput r) throws SQLException {
        final Long id;
        try (PreparedStatement ps = c.prepareStatement("SELECT id FROM recipe WHERE title = ? AND version = 0")) {
            ps.setString(1, r.title());
            try (ResultSet rs = ps.executeQuery()) {
                id = rs.next() ? rs.getLong(1) : null;
            }
        }
        if (id == null) {
            return;
        }
        for (final String table : List.of("recipe_step", "recipe_note")) {
            try (PreparedStatement ps = c.prepareStatement("DELETE FROM " + table + " WHERE recipe_id = ?")) {
                ps.setLong(1, id);
                ps.executeUpdate();
            }
        }
        insertTexts(c, id, r);
    }

    private static void insertTexts(final Connection c, final long id, final RecipeInput r) throws SQLException {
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
}
