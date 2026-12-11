package homelab.recipes;

import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * One photo per recipe, stored in the database so the backup of {@code homelab_portal} covers it. The
 * browser scales it down before the upload, the server only checks type and size.
 */
@Service
public class RecipePhotos {

    static final int MAX_BYTES = 3 * 1024 * 1024;

    private final JdbcClient jdbc;

    public RecipePhotos(final JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public record Photo(String contentType, byte[] data) {
    }

    @Transactional(readOnly = true)
    public Optional<Photo> get(final long recipeId) {
        return jdbc.sql("SELECT content_type, data FROM recipe_photo WHERE recipe_id = ?")
                .param(recipeId)
                .query((rs, n) -> new Photo(rs.getString(1), rs.getBytes(2)))
                .optional();
    }

    /**
     * @return the new photo version, empty if the recipe doesn't exist
     * @throws IllegalArgumentException if the bytes aren't a JPEG, PNG or WebP image or too big
     */
    @Transactional
    public Optional<Integer> put(final long recipeId, final byte[] data) {
        final String type = detectType(data);
        final int updated = jdbc.sql("UPDATE recipe SET photo_version = ABS(COALESCE(photo_version, 0)) + 1 WHERE id = ?")
                .param(recipeId).update();
        if (updated == 0) {
            return Optional.empty();
        }
        jdbc.sql("DELETE FROM recipe_photo WHERE recipe_id = ?").param(recipeId).update();
        jdbc.sql("INSERT INTO recipe_photo (recipe_id, content_type, data) VALUES (?, ?, ?)")
                .params(recipeId, type, data).update();
        return Optional.of(jdbc.sql("SELECT photo_version FROM recipe WHERE id = ?")
                .param(recipeId).query(Integer.class).single());
    }

    /**
     * @return false if the recipe had no photo
     */
    @Transactional
    public boolean delete(final long recipeId) {
        // negative instead of NULL, so the next upload gets a new version and a new photo URL
        jdbc.sql("UPDATE recipe SET photo_version = -ABS(photo_version) WHERE id = ?").param(recipeId).update();
        return jdbc.sql("DELETE FROM recipe_photo WHERE recipe_id = ?").param(recipeId).update() > 0;
    }

    // magic bytes instead of the Content-Type header, which the client chooses freely
    static String detectType(final byte[] d) {
        if (d == null || d.length < 12) {
            throw new IllegalArgumentException("not an image");
        }
        if (d.length > MAX_BYTES) {
            throw new IllegalArgumentException("image larger than " + MAX_BYTES + " bytes");
        }
        if ((d[0] & 0xff) == 0xff && (d[1] & 0xff) == 0xd8 && (d[2] & 0xff) == 0xff) {
            return "image/jpeg";
        }
        if ((d[0] & 0xff) == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G') {
            return "image/png";
        }
        if (d[0] == 'R' && d[1] == 'I' && d[2] == 'F' && d[3] == 'F' && d[8] == 'W' && d[9] == 'E' && d[10] == 'B'
                && d[11] == 'P') {
            return "image/webp";
        }
        throw new IllegalArgumentException("only jpeg, png or webp");
    }
}
