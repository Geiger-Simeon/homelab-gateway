package homelab.recipes;

import java.text.Collator;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RecipeService {

    static final Comparator<String> GERMAN = Collator.getInstance(Locale.GERMAN)::compare;

    private final RecipeRepository repository;
    private final RecipeTags tags;

    public RecipeService(final RecipeRepository repository, final RecipeTags tags) {
        this.repository = repository;
        this.tags = tags;
    }

    @Transactional(readOnly = true)
    public List<RecipeViews.Summary> list() {
        return repository.findAll().stream()
                .map(RecipeViews.Summary::of)
                .sorted(Comparator.comparing(RecipeViews.Summary::title, GERMAN))
                .toList();
    }

    @Transactional(readOnly = true)
    public Optional<RecipeViews.Detail> get(final long id) {
        return repository.findById(id).map(RecipeViews.Detail::of);
    }

    @Transactional
    public RecipeViews.Detail create(final RecipeInput input) {
        final Recipe recipe = new Recipe();
        recipe.apply(input, tags.canonical(input.tags()));
        return RecipeViews.Detail.of(repository.saveAndFlush(recipe));
    }

    /**
     * @return empty if the recipe doesn't exist
     * @throws ObjectOptimisticLockingFailureException if someone saved it since the client loaded it
     */
    @Transactional
    public Optional<RecipeViews.Detail> update(final long id, final RecipeInput input) {
        return repository.findById(id).map(recipe -> {
            if (input.version() == null || input.version() != recipe.version()) {
                throw new ObjectOptimisticLockingFailureException(Recipe.class, id);
            }
            recipe.apply(input, tags.canonical(input.tags()));
            return RecipeViews.Detail.of(repository.saveAndFlush(recipe));
        });
    }

    /**
     * @return false if there was nothing to delete
     */
    @Transactional
    public boolean delete(final long id) {
        if (!repository.existsById(id)) {
            return false;
        }
        repository.deleteById(id);
        return true;
    }
}
