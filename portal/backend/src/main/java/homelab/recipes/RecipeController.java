package homelab.recipes;

import java.net.URI;
import java.util.List;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Recipe book API. Who may read and write is set in {@link homelab.auth.SecurityConfig}.
 */
@RestController
@RequestMapping("/api/recipes")
public class RecipeController {

    private final RecipeService service;

    public RecipeController(final RecipeService service) {
        this.service = service;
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

    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    ProblemDetail conflict() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "the recipe was changed in the meantime, reload it");
    }
}
