package homelab.recipes;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Named kcal ranges per user for the recipe list ("Mittagessen 500 bis 700"). Users who never saved any
 * get the defaults.
 */
@Service
public class KcalFilters {

    static final List<Filter> DEFAULTS = List.of(
            new Filter("Mittagessen", 500, 700),
            new Filter("Abendessen", 700, 1000));

    private final JdbcClient jdbc;

    public KcalFilters(final JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Both bounds inclusive, an empty bound means no limit.
     */
    public record Filter(
            @NotBlank @Size(max = 30) String name,
            @Min(0) @Max(10_000) Integer kcalMin,
            @Min(0) @Max(10_000) Integer kcalMax) {

        @AssertTrue(message = "kcalMin must not be above kcalMax")
        public boolean isRangeValid() {
            return kcalMin == null || kcalMax == null || kcalMin <= kcalMax;
        }
    }

    public record Filters(@NotNull @Size(max = 20) List<@Valid @NotNull Filter> filters) {
    }

    @Transactional(readOnly = true)
    public List<Filter> get(final String owner) {
        final boolean saved = jdbc.sql("SELECT COUNT(*) FROM kcal_filter_owner WHERE owner = ?")
                .param(owner).query(Integer.class).single() > 0;
        if (!saved) {
            return DEFAULTS;
        }
        return jdbc.sql("SELECT name, kcal_min, kcal_max FROM kcal_filter WHERE owner = ? ORDER BY sort_order")
                .param(owner)
                .query((rs, n) -> new Filter(rs.getString(1), (Integer) rs.getObject(2), (Integer) rs.getObject(3)))
                .list();
    }

    @Transactional
    public List<Filter> replace(final String owner, final List<Filter> filters) {
        jdbc.sql("DELETE FROM kcal_filter WHERE owner = ?").param(owner).update();
        jdbc.sql("DELETE FROM kcal_filter_owner WHERE owner = ?").param(owner).update();
        jdbc.sql("INSERT INTO kcal_filter_owner (owner) VALUES (?)").param(owner).update();
        for (int i = 0; i < filters.size(); i++) {
            final Filter f = filters.get(i);
            jdbc.sql("INSERT INTO kcal_filter (owner, sort_order, name, kcal_min, kcal_max) VALUES (?, ?, ?, ?, ?)")
                    .params(owner, i, f.name().strip(), f.kcalMin(), f.kcalMax()).update();
        }
        return get(owner);
    }
}
