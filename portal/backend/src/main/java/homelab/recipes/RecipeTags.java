package homelab.recipes;

import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.TreeMap;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Tags are free text on the recipes, there is no tag table: a tag exists as long as one recipe uses it.
 * Spelling is unified case-insensitively, so "vegan" joins an existing "Vegan".
 */
@Service
public class RecipeTags {

    private final JdbcClient jdbc;

    public RecipeTags(final JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * @return the tags stripped, without case-insensitive duplicates, in the spelling already in use
     */
    @Transactional(readOnly = true)
    public Set<String> canonical(final Collection<String> tags) {
        final TreeMap<String, String> known = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        jdbc.sql("SELECT DISTINCT tag FROM recipe_tag").query(String.class).list()
                .forEach(t -> known.putIfAbsent(t, t));
        final TreeMap<String, String> result = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        tags.stream().map(String::strip).forEach(t -> result.putIfAbsent(t, known.getOrDefault(t, t)));
        return Set.copyOf(result.values());
    }

    /**
     * Renames a tag on every recipe. Renaming onto an existing tag merges both.
     */
    @Transactional
    public void rename(final String from, final String to) {
        final String target = canonical(List.of(to)).iterator().next();
        if (from.strip().equalsIgnoreCase(target)) {
            jdbc.sql("UPDATE recipe_tag SET tag = ? WHERE tag = ?").params(target, from.strip()).update();
            return;
        }
        jdbc.sql("""
                        INSERT INTO recipe_tag (recipe_id, tag)
                        SELECT recipe_id, ? FROM recipe_tag
                        WHERE tag = ? AND recipe_id NOT IN (SELECT recipe_id FROM recipe_tag WHERE tag = ?)""")
                .params(target, from.strip(), target).update();
        delete(from);
    }

    @Transactional
    public void delete(final String tag) {
        jdbc.sql("DELETE FROM recipe_tag WHERE tag = ?").param(tag.strip()).update();
    }
}
