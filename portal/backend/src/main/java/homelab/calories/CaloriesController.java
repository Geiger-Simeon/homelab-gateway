package homelab.calories;

import java.time.LocalDate;
import java.util.List;

import homelab.auth.UserId;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Calorie counter API. Access needs the app role (SecurityConfig), every call works on the caller's own data.
 */
@RestController
@RequestMapping("/api/calories")
public class CaloriesController {

    private final CaloriesService service;
    private final OpenFoodFacts openFoodFacts;

    public CaloriesController(final CaloriesService service, final OpenFoodFacts openFoodFacts) {
        this.service = service;
        this.openFoodFacts = openFoodFacts;
    }

    /**
     * Entra object id, see {@link UserId}; a token without any id gets no data.
     */
    static String owner(final Jwt jwt) {
        final String id = UserId.of(jwt);
        if (id == null || id.isBlank()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "no user id in token");
        }
        return id;
    }

    @GetMapping("/days/{date}")
    public DayView day(@AuthenticationPrincipal final Jwt jwt,
                       @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) final LocalDate date) {
        return service.day(owner(jwt), date);
    }

    @GetMapping("/days")
    public List<DaySummary> range(@AuthenticationPrincipal final Jwt jwt,
                                  @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) final LocalDate from,
                                  @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) final LocalDate to) {
        return service.range(owner(jwt), from, to);
    }

    @PostMapping("/entries")
    @ResponseStatus(HttpStatus.CREATED)
    public EntryView add(@AuthenticationPrincipal final Jwt jwt, @Valid @RequestBody final NewEntry in) {
        return service.add(owner(jwt), in);
    }

    @PatchMapping("/entries/{id}")
    public EntryView change(@AuthenticationPrincipal final Jwt jwt, @PathVariable final long id,
                            @Valid @RequestBody final EntryChange in) {
        return service.change(owner(jwt), id, in);
    }

    @DeleteMapping("/entries/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal final Jwt jwt, @PathVariable final long id) {
        service.delete(owner(jwt), id);
    }

    @GetMapping("/foods")
    public List<PickView> search(@AuthenticationPrincipal final Jwt jwt, @RequestParam("q") final String query) {
        return service.searchFoods(owner(jwt), query);
    }

    /**
     * Draft of an own food from Open Food Facts for a barcode that no own food has. An unknown product is the
     * normal case, so it is 204 and not an error.
     */
    @GetMapping("/foods/lookup/{barcode}")
    public ResponseEntity<FoodInput> lookup(@PathVariable final String barcode) {
        if (!barcode.matches("\\d{8,14}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "barcode");
        }
        return openFoodFacts.lookup(barcode).map(ResponseEntity::ok).orElse(ResponseEntity.noContent().build());
    }

    @GetMapping("/foods/recent")
    public List<PickView> recent(@AuthenticationPrincipal final Jwt jwt) {
        return service.recent(owner(jwt));
    }

    @GetMapping("/foods/own")
    public List<PickView> own(@AuthenticationPrincipal final Jwt jwt) {
        return service.ownFoods(owner(jwt));
    }

    @PostMapping("/foods")
    @ResponseStatus(HttpStatus.CREATED)
    public PickView createFood(@AuthenticationPrincipal final Jwt jwt, @Valid @RequestBody final FoodInput in) {
        return service.createFood(owner(jwt), in);
    }

    @PutMapping("/foods/{id}")
    public PickView updateFood(@AuthenticationPrincipal final Jwt jwt, @PathVariable final long id,
                               @Valid @RequestBody final FoodInput in) {
        return service.updateFood(owner(jwt), id, in);
    }

    @DeleteMapping("/foods/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteFood(@AuthenticationPrincipal final Jwt jwt, @PathVariable final long id) {
        service.deleteFood(owner(jwt), id);
    }

    @GetMapping("/templates")
    public List<TemplateView> templates(@AuthenticationPrincipal final Jwt jwt) {
        return service.templates(owner(jwt));
    }

    @PostMapping("/templates")
    @ResponseStatus(HttpStatus.CREATED)
    public TemplateView saveTemplate(@AuthenticationPrincipal final Jwt jwt, @Valid @RequestBody final NewTemplate in) {
        return service.saveTemplate(owner(jwt), in);
    }

    @PostMapping("/templates/{id}/apply")
    public List<EntryView> applyTemplate(@AuthenticationPrincipal final Jwt jwt, @PathVariable final long id,
                                         @Valid @RequestBody final ApplyTemplate in) {
        return service.applyTemplate(owner(jwt), id, in);
    }

    @DeleteMapping("/templates/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteTemplate(@AuthenticationPrincipal final Jwt jwt, @PathVariable final long id) {
        service.deleteTemplate(owner(jwt), id);
    }

    @GetMapping("/goals")
    public GoalsView goals(@AuthenticationPrincipal final Jwt jwt) {
        return service.goals(owner(jwt));
    }

    @PutMapping("/goals")
    public GoalsView setGoals(@AuthenticationPrincipal final Jwt jwt, @Valid @RequestBody final GoalsView in) {
        return service.setGoals(owner(jwt), in);
    }
}
