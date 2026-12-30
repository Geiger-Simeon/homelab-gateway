package homelab.recipes;

import java.net.URI;
import java.time.Duration;
import java.util.List;

import homelab.auth.UserId;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Recipe book API. Who may read and write is set in {@link homelab.auth.SecurityConfig}.
 */
@RestController
@RequestMapping("/api/recipes")
public class RecipeController {

    private static final CacheControl PHOTO_CACHE = CacheControl.maxAge(Duration.ofDays(365)).cachePrivate().immutable();

    private final RecipeService service;
    private final RecipeTags tags;
    private final RecipePhotos photos;
    private final KcalFilters filters;

    public RecipeController(final RecipeService service, final RecipeTags tags, final RecipePhotos photos,
                            final KcalFilters filters) {
        this.service = service;
        this.tags = tags;
        this.photos = photos;
        this.filters = filters;
    }

    @GetMapping
    public List<RecipeViews.Summary> list() {
        return service.list();
    }

    @GetMapping("/schema")
    public RecipeViews.Schema schema() {
        return RecipeViews.Schema.current();
    }

    @GetMapping("/{id}")
    public ResponseEntity<RecipeViews.Detail> get(@PathVariable final long id) {
        return ResponseEntity.of(service.get(id));
    }

    @PostMapping
    public ResponseEntity<RecipeViews.Detail> create(@Valid @RequestBody final RecipeInput input) {
        final RecipeViews.Detail created = service.create(input);
        return ResponseEntity.created(URI.create("/api/recipes/" + created.id())).body(created);
    }

    @PutMapping("/{id}")
    public ResponseEntity<RecipeViews.Detail> update(@PathVariable final long id,
                                                     @Valid @RequestBody final RecipeInput input) {
        return ResponseEntity.of(service.update(id, input));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable final long id) {
        return service.delete(id) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    public record TagRename(@NotBlank @Size(max = 30) String from, @NotBlank @Size(max = 30) String to) {
    }

    /**
     * Renames a tag on all recipes, onto an existing tag it merges. The tag list itself comes from the recipes.
     */
    @PutMapping("/tags")
    public ResponseEntity<Void> renameTag(@Valid @RequestBody final TagRename body) {
        tags.rename(body.from(), body.to());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/tags")
    public ResponseEntity<Void> deleteTag(@RequestParam final String name) {
        tags.delete(name);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/filters")
    public KcalFilters.Filters getFilters(@AuthenticationPrincipal final Jwt jwt) {
        return new KcalFilters.Filters(filters.get(UserId.of(jwt)));
    }

    @PutMapping("/filters")
    public KcalFilters.Filters putFilters(@AuthenticationPrincipal final Jwt jwt,
                                          @Valid @RequestBody final KcalFilters.Filters body) {
        return new KcalFilters.Filters(filters.replace(UserId.of(jwt), body.filters()));
    }

    /**
     * The frontend adds {@code ?v=<photoVersion>}, so the long cache is safe: a new upload is a new URL.
     */
    @GetMapping("/{id}/photo")
    public ResponseEntity<byte[]> photo(@PathVariable final long id) {
        return photos.get(id)
                .map(p -> ResponseEntity.ok().cacheControl(PHOTO_CACHE)
                        .contentType(MediaType.parseMediaType(p.contentType())).body(p.data()))
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @PutMapping(path = "/{id}/photo", consumes = {"image/jpeg", "image/png", "image/webp"})
    public ResponseEntity<PhotoVersion> putPhoto(@PathVariable final long id, @RequestBody final byte[] data) {
        return photos.put(id, data)
                .map(v -> ResponseEntity.ok(new PhotoVersion(v)))
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}/photo")
    public ResponseEntity<Void> deletePhoto(@PathVariable final long id) {
        return photos.delete(id) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    public record PhotoVersion(int photoVersion) {
    }

    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    ProblemDetail conflict() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "the recipe was changed in the meantime, reload it");
    }

    @ExceptionHandler(IllegalArgumentException.class)
    ProblemDetail badImage(final IllegalArgumentException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());
    }
}
