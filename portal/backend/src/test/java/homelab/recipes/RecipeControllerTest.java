package homelab.recipes;

import java.util.List;

import homelab.auth.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = {
        "portal.auth.tenant-id=11111111-1111-1111-1111-111111111111",
        "portal.auth.client-id=22222222-2222-2222-2222-222222222222"
})
class RecipeControllerTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private static final String NEW_RECIPE = """
            {
              "title": "  Testauflauf  ",
              "category": "HAUPTGERICHT",
              "servings": 2,
              "durationMinutes": 40,
              "kcalPerServing": 600,
              "proteinPerServing": 35,
              "tags": ["VEGETARISCH", "EINFRIERBAR"],
              "ingredientGroups": [
                {"name": "", "ingredients": [
                  {"amount": 250, "unit": "G", "name": "Nudeln", "note": "roh"},
                  {"name": "Salz"}
                ]},
                {"name": "Sauce", "ingredients": [
                  {"amount": 1, "amountMax": 2, "unit": "ZEHE", "name": "Knoblauch"},
                  {"amount": 1, "unit": "PRISE", "name": "Zucker", "scalable": false}
                ]}
              ],
              "steps": ["Nudeln kochen.", "Alles mischen."],
              "notes": []
            }
            """;

    @Autowired
    MockMvc mvc;

    @Test
    void givenNoToken_whenListingRecipes_thenUnauthorized() throws Exception {
        mvc.perform(get("/api/recipes")).andExpect(status().isUnauthorized());
    }

    @Test
    void givenUserWithoutRecipeRole_whenListingRecipes_thenForbidden() throws Exception {
        mvc.perform(get("/api/recipes").with(user("app-nextcloud"))).andExpect(status().isForbidden());
    }

    @Test
    void givenSeededDatabase_whenListingRecipes_thenAllSeedRecipesSortedByTitle() throws Exception {
        // when
        final var result = mvc.perform(get("/api/recipes").with(cook()));

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(12)))
                .andExpect(jsonPath("$[0].title").value("Hähnchen-Reis-Pfanne mit Brokkoli"))
                .andExpect(jsonPath("$[?(@.title == 'Zimtschnecken')].category").value(contains("DESSERT")))
                .andExpect(jsonPath("$[?(@.title == 'Linsen-Bolognese mit Nudeln')].tags[*]",
                        contains("EINFRIERBAR", "VEGETARISCH")));
    }

    @Test
    void givenCalorieRoleOnly_whenReadingRecipes_thenAllowedButWritingIsForbidden() throws Exception {
        mvc.perform(get("/api/recipes").with(user("app-kalorien"))).andExpect(status().isOk());

        mvc.perform(post("/api/recipes").with(user("app-kalorien"))
                        .contentType(MediaType.APPLICATION_JSON).content(NEW_RECIPE))
                .andExpect(status().isForbidden());
    }

    @Test
    void givenNewRecipe_whenCreating_thenStoredWithGroupsAndTrimmedText() throws Exception {
        // when
        final var created = mvc.perform(post("/api/recipes").with(cook())
                .contentType(MediaType.APPLICATION_JSON).content(NEW_RECIPE));

        // then
        created.andExpect(status().isCreated())
                .andExpect(header().exists("Location"))
                .andExpect(jsonPath("$.title").value("Testauflauf"))
                .andExpect(jsonPath("$.tags", contains("EINFRIERBAR", "VEGETARISCH")))
                .andExpect(jsonPath("$.ingredientGroups", hasSize(2)))
                .andExpect(jsonPath("$.ingredientGroups[0].name").doesNotExist())
                .andExpect(jsonPath("$.ingredientGroups[0].ingredients[0].amount").value(250))
                .andExpect(jsonPath("$.ingredientGroups[0].ingredients[1].unit").doesNotExist())
                .andExpect(jsonPath("$.ingredientGroups[1].name").value("Sauce"))
                .andExpect(jsonPath("$.ingredientGroups[1].ingredients[0].amountMax").value(2))
                .andExpect(jsonPath("$.ingredientGroups[1].ingredients[1].scalable").value(false))
                .andExpect(jsonPath("$.steps", hasSize(2)));

        final long id = id(created.andReturn().getResponse().getContentAsString());
        mvc.perform(get("/api/recipes/" + id).with(cook()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ingredientGroups[0].ingredients[0].note").value("roh"));
    }

    @Test
    void givenCurrentVersion_whenUpdating_thenSavedAndVersionIncreases() throws Exception {
        // given
        final JsonNode recipe = create();
        final String body = NEW_RECIPE.replace("\"title\": \"  Testauflauf  \"",
                "\"version\": " + recipe.get("version").asLong() + ", \"title\": \"Neuer Titel\"");

        // when
        final var result = mvc.perform(put("/api/recipes/" + recipe.get("id").asLong()).with(cook())
                .contentType(MediaType.APPLICATION_JSON).content(body));

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Neuer Titel"))
                .andExpect(jsonPath("$.version").value(recipe.get("version").asLong() + 1));
    }

    @Test
    void givenOutdatedVersion_whenUpdating_thenConflict() throws Exception {
        // given
        final JsonNode recipe = create();
        final String body = NEW_RECIPE.replace("\"title\"",
                "\"version\": " + (recipe.get("version").asLong() + 5) + ", \"title\"");

        // when
        final var result = mvc.perform(put("/api/recipes/" + recipe.get("id").asLong()).with(cook())
                .contentType(MediaType.APPLICATION_JSON).content(body));

        // then
        result.andExpect(status().isConflict());
    }

    @Test
    void givenUnknownId_whenUpdating_thenNotFound() throws Exception {
        mvc.perform(put("/api/recipes/999999").with(cook())
                        .contentType(MediaType.APPLICATION_JSON).content(NEW_RECIPE.replace("\"title\"", "\"version\": 0, \"title\"")))
                .andExpect(status().isNotFound());
    }

    @Test
    void givenBlankTitle_whenCreating_thenBadRequest() throws Exception {
        mvc.perform(post("/api/recipes").with(cook()).contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_RECIPE.replace("  Testauflauf  ", " ")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void givenAmountWithoutUnit_whenCreating_thenBadRequest() throws Exception {
        mvc.perform(post("/api/recipes").with(cook()).contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_RECIPE.replace("{\"name\": \"Salz\"}", "{\"amount\": 1, \"name\": \"Salz\"}")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void givenRangeBelowAmount_whenCreating_thenBadRequest() throws Exception {
        mvc.perform(post("/api/recipes").with(cook()).contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_RECIPE.replace("\"amount\": 1, \"amountMax\": 2", "\"amount\": 3, \"amountMax\": 2")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void givenUnknownTag_whenCreating_thenBadRequest() throws Exception {
        mvc.perform(post("/api/recipes").with(cook()).contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_RECIPE.replace("\"VEGETARISCH\"", "\"BACKEN\"")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void givenExistingRecipe_whenDeleting_thenGone() throws Exception {
        // given
        final long id = create().get("id").asLong();

        // when
        mvc.perform(delete("/api/recipes/" + id).with(cook())).andExpect(status().isNoContent());

        // then
        mvc.perform(get("/api/recipes/" + id).with(cook())).andExpect(status().isNotFound());
        mvc.perform(get("/api/recipes").with(cook()))
                .andExpect(jsonPath("$[*].id", not(hasItem((int) id))));
    }

    @Test
    void whenGettingSchema_thenFixedCategoriesTagsAndUnits() throws Exception {
        mvc.perform(get("/api/recipes/schema").with(cook()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categories[*].label", hasItem("Dessert")))
                .andExpect(jsonPath("$.tags[*].id", contains("EINFRIERBAR", "KALT", "VEGETARISCH")))
                .andExpect(jsonPath("$.units[?(@.id == 'ZEHE')].plural").value(contains("Zehen")));
    }

    private JsonNode create() throws Exception {
        final String body = mvc.perform(post("/api/recipes").with(cook())
                        .contentType(MediaType.APPLICATION_JSON).content(NEW_RECIPE))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return JSON.readTree(body);
    }

    private static long id(final String body) {
        return JSON.readTree(body).get("id").asLong();
    }

    private static JwtRequestPostProcessor cook() {
        return user(SecurityConfig.RECIPES_ROLE);
    }

    private static JwtRequestPostProcessor user(final String... roles) {
        return jwt()
                .jwt(j -> j
                        .claim("name", "Max Mustermann")
                        .claim("preferred_username", "max@homelab.test")
                        .claim(SecurityConfig.ROLES_CLAIM, List.of(roles)))
                .authorities(SecurityConfig.rolesConverter());
    }
}
