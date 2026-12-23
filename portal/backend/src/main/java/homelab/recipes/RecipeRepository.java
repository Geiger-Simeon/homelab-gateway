package homelab.recipes;

import java.util.List;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RecipeRepository extends JpaRepository<Recipe, Long> {

    // the list shows the tags, fetch them in the same query
    @EntityGraph(attributePaths = "tags")
    @Override
    List<Recipe> findAll();
}
