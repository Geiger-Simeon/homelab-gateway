package homelab.recipes;

import homelab.auth.UserId;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The signed-in user's shopping list, nobody else's is reachable.
 */
@RestController
@RequestMapping("/api/shopping")
public class ShoppingController {

    private final ShoppingList list;

    public ShoppingController(final ShoppingList list) {
        this.list = list;
    }

    public record Done(boolean done) {
    }

    @GetMapping
    public ShoppingList.View get(@AuthenticationPrincipal final Jwt jwt) {
        return list.get(UserId.of(jwt));
    }

    @PostMapping
    public ShoppingList.View add(@AuthenticationPrincipal final Jwt jwt,
                                 @Valid @RequestBody final ShoppingList.Add add) {
        return list.add(UserId.of(jwt), add);
    }

    @PatchMapping("/items/{id}")
    public ResponseEntity<Void> setDone(@AuthenticationPrincipal final Jwt jwt, @PathVariable final long id,
                                        @RequestBody final Done body) {
        return list.setDone(UserId.of(jwt), id, body.done())
                ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    @DeleteMapping("/items/{id}")
    public ResponseEntity<Void> remove(@AuthenticationPrincipal final Jwt jwt, @PathVariable final long id) {
        return list.remove(UserId.of(jwt), id)
                ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    /**
     * {@code ?done=true} removes the ticked items, without it the whole list goes.
     */
    @DeleteMapping
    public ShoppingList.View clear(@AuthenticationPrincipal final Jwt jwt,
                                   @RequestParam(defaultValue = "false") final boolean done) {
        return list.clear(UserId.of(jwt), done);
    }
}
