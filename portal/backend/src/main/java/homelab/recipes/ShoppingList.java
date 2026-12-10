package homelab.recipes;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * One shopping list per user. The client sends the lines already scaled to the chosen servings; the same
 * ingredient (name, unit) from several recipes adds up to one line.
 */
@Service
public class ShoppingList {

    private static final String ITEM_COLUMNS = "id, name, unit, amount, amount_max, shop_category, done";

    private static final RowMapper<Item> ITEM = (rs, n) -> new Item(rs.getLong(1), rs.getString(2),
            unit(rs.getString(3)), RecipeViews.strip(rs.getBigDecimal(4)), RecipeViews.strip(rs.getBigDecimal(5)),
            category(rs.getString(6)), rs.getBoolean(7));

    private final JdbcClient jdbc;

    public ShoppingList(final JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public record Item(long id, String name, Unit unit, BigDecimal amount, BigDecimal amountMax,
                       ShopCategory shopCategory, boolean done) {
    }

    public record Source(String title, int servings) {
    }

    public record View(List<Item> items, List<Source> sources) {
    }

    public record Line(
            @NotBlank @Size(max = 120) String name,
            Unit unit,
            @DecimalMin("0") @Digits(integer = 8, fraction = 2) BigDecimal amount,
            @DecimalMin("0") @Digits(integer = 8, fraction = 2) BigDecimal amountMax,
            ShopCategory shopCategory) {
    }

    public record Add(
            @NotBlank @Size(max = 120) String recipeTitle,
            @Min(1) @Max(100) int servings,
            @NotNull @Size(min = 1, max = 100) List<@Valid @NotNull Line> lines) {
    }

    @Transactional(readOnly = true)
    public View get(final String owner) {
        final List<Item> items = jdbc.sql("SELECT " + ITEM_COLUMNS + " FROM shopping_item WHERE owner = ? ORDER BY id")
                .param(owner).query(ITEM).list();
        final List<Source> sources = jdbc.sql("SELECT title, servings FROM shopping_source WHERE owner = ? ORDER BY id")
                .param(owner)
                .query((rs, n) -> new Source(rs.getString(1), rs.getInt(2)))
                .list();
        return new View(items, sources);
    }

    @Transactional
    public View add(final String owner, final Add add) {
        for (final Line line : add.lines()) {
            merge(owner, line);
        }
        jdbc.sql("INSERT INTO shopping_source (owner, title, servings) VALUES (?, ?, ?)")
                .params(owner, add.recipeTitle().strip(), add.servings()).update();
        return get(owner);
    }

    private void merge(final String owner, final Line line) {
        final String name = line.name().strip();
        // same name (case-insensitive) and unit, and either both or neither have an amount
        final Optional<Item> existing = jdbc.sql("SELECT " + ITEM_COLUMNS + " FROM shopping_item"
                        + " WHERE owner = ? AND LOWER(name) = LOWER(?) AND COALESCE(unit, '') = ?"
                        + " AND (amount IS NULL) = ? ORDER BY id LIMIT 1")
                .params(owner, name, line.unit() == null ? "" : line.unit().name(), line.amount() == null)
                .query(ITEM).optional();
        if (existing.isEmpty()) {
            jdbc.sql("""
                            INSERT INTO shopping_item (owner, name, unit, amount, amount_max, shop_category, done)
                            VALUES (?, ?, ?, ?, ?, ?, FALSE)""")
                    .params(owner, name, line.unit() == null ? null : line.unit().name(), line.amount(),
                            line.amountMax(), line.shopCategory() == null ? null : line.shopCategory().name())
                    .update();
            return;
        }
        final Item item = existing.get();
        BigDecimal amount = item.amount();
        BigDecimal amountMax = item.amountMax();
        if (line.amount() != null) {
            if (amountMax != null || line.amountMax() != null) {
                amountMax = (amountMax != null ? amountMax : amount)
                        .add(line.amountMax() != null ? line.amountMax() : line.amount());
            }
            amount = amount.add(line.amount());
        }
        jdbc.sql("UPDATE shopping_item SET amount = ?, amount_max = ?, done = FALSE WHERE id = ?")
                .params(amount, amountMax, item.id()).update();
    }

    /**
     * @return false if the item doesn't belong to this user
     */
    @Transactional
    public boolean setDone(final String owner, final long id, final boolean done) {
        return jdbc.sql("UPDATE shopping_item SET done = ? WHERE id = ? AND owner = ?")
                .params(done, id, owner).update() > 0;
    }

    @Transactional
    public boolean remove(final String owner, final long id) {
        final boolean removed = jdbc.sql("DELETE FROM shopping_item WHERE id = ? AND owner = ?")
                .params(id, owner).update() > 0;
        dropSourcesIfEmpty(owner);
        return removed;
    }

    /**
     * @param onlyDone true removes the ticked items, false empties the whole list
     */
    @Transactional
    public View clear(final String owner, final boolean onlyDone) {
        jdbc.sql("DELETE FROM shopping_item WHERE owner = ?" + (onlyDone ? " AND done = TRUE" : ""))
                .param(owner).update();
        dropSourcesIfEmpty(owner);
        return get(owner);
    }

    private void dropSourcesIfEmpty(final String owner) {
        final int left = jdbc.sql("SELECT COUNT(*) FROM shopping_item WHERE owner = ?")
                .param(owner).query(Integer.class).single();
        if (left == 0) {
            jdbc.sql("DELETE FROM shopping_source WHERE owner = ?").param(owner).update();
        }
    }

    private static Unit unit(final String value) {
        return value == null ? null : Unit.valueOf(value);
    }

    private static ShopCategory category(final String value) {
        return value == null ? null : ShopCategory.valueOf(value);
    }
}
