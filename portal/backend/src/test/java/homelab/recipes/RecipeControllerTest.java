package homelab.recipes;

import java.util.List;

import homelab.auth.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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
              "servings": 2,
              "durationMinutes": 40,
              "kcalPerServing": 600,
              "proteinPerServing": 35,
              "tags": ["Vegetarisch", " einfrierbar ", "Einfrierbar"],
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
        // given
        final var request = get("/api/recipes");

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isUnauthorized());
    }

    @Test
    void givenUserWithoutRecipeRole_whenListingRecipes_thenForbidden() throws Exception {
        // given
        final var request = get("/api/recipes").with(user("app-nextcloud"));

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isForbidden());
    }

    @Test
    void givenSeededDatabase_whenListingRecipes_thenAllSeedRecipesSortedByTitle() throws Exception {
        // given
        final var request = get("/api/recipes").with(cook());

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(12)))
                .andExpect(jsonPath("$[0].title").value("Hähnchen-Reis-Pfanne mit Brokkoli"))
                .andExpect(jsonPath("$[?(@.title == 'Zimtschnecken')].tags[*]", contains("Dessert", "Vegetarisch")))
                .andExpect(jsonPath("$[?(@.title == 'Linsen-Bolognese mit Nudeln')].tags[*]",
                        contains("Einfrierbar", "Vegetarisch")))
                .andExpect(jsonPath("$[*].tags[*]", not(hasItem("Hauptgericht"))));
    }

    @Test
    void givenCalorieRoleOnly_whenReadingAndWritingRecipes_thenReadAllowedWriteForbidden() throws Exception {
        // given
        final var read = get("/api/recipes").with(user("app-kalorien"));
        final var write = post("/api/recipes").with(user("app-kalorien"))
                .contentType(MediaType.APPLICATION_JSON).content(NEW_RECIPE);

        // when
        final var readResult = mvc.perform(read);
        final var writeResult = mvc.perform(write);

        // then
        readResult.andExpect(status().isOk());
        writeResult.andExpect(status().isForbidden());
    }

    @Test
    void givenNewRecipe_whenCreating_thenStoredWithGroupsAndTrimmedText() throws Exception {
        // given
        final var request = post("/api/recipes").with(cook())
                .contentType(MediaType.APPLICATION_JSON).content(NEW_RECIPE);

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isCreated())
                .andExpect(header().exists("Location"))
                .andExpect(jsonPath("$.title").value("Testauflauf"))
                // spelling of the seed recipes wins, case-insensitive duplicates are dropped
                .andExpect(jsonPath("$.tags", contains("Einfrierbar", "Vegetarisch")))
                .andExpect(jsonPath("$.ingredientGroups", hasSize(2)))
                .andExpect(jsonPath("$.ingredientGroups[0].name").doesNotExist())
                .andExpect(jsonPath("$.ingredientGroups[0].ingredients[0].amount").value(250))
                .andExpect(jsonPath("$.ingredientGroups[0].ingredients[1].unit").doesNotExist())
                .andExpect(jsonPath("$.ingredientGroups[1].name").value("Sauce"))
                .andExpect(jsonPath("$.ingredientGroups[1].ingredients[0].amountMax").value(2))
                .andExpect(jsonPath("$.ingredientGroups[1].ingredients[1].scalable").value(false))
                .andExpect(jsonPath("$.steps", hasSize(2)));
        final long id = JSON.readTree(result.andReturn().getResponse().getContentAsString()).get("id").asLong();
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
        final var request = put("/api/recipes/" + recipe.get("id").asLong()).with(cook())
                .contentType(MediaType.APPLICATION_JSON).content(body);

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Neuer Titel"))
                .andExpect(jsonPath("$.version").value(recipe.get("version").asLong() + 1));
    }

    @Test
    void givenOutdatedVersion_whenUpdating_thenConflict() throws Exception {
        // given
        final JsonNode recipe = create();
        final var request = put("/api/recipes/" + recipe.get("id").asLong()).with(cook())
                .contentType(MediaType.APPLICATION_JSON)
                .content(withVersion(recipe.get("version").asLong() + 5));

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isConflict());
    }

    @Test
    void givenUnknownId_whenUpdating_thenNotFound() throws Exception {
        // given
        final var request = put("/api/recipes/999999").with(cook())
                .contentType(MediaType.APPLICATION_JSON).content(withVersion(0));

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isNotFound());
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            // blank title
            "\"  Testauflauf  \"|\" \"",
            // amount without unit
            "{\"name\": \"Salz\"}|{\"amount\": 1, \"name\": \"Salz\"}",
            // upper end of the range below the amount
            "\"amount\": 1, \"amountMax\": 2|\"amount\": 3, \"amountMax\": 2",
            // blank tag
            "\"Vegetarisch\"|\" \""
    })
    void givenInvalidRecipe_whenCreating_thenBadRequest(final String valid, final String invalid) throws Exception {
        // given
        final var request = post("/api/recipes").with(cook()).contentType(MediaType.APPLICATION_JSON)
                .content(NEW_RECIPE.replace(valid, invalid));

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isBadRequest());
    }

    @Test
    void givenExistingRecipe_whenDeleting_thenGone() throws Exception {
        // given
        final long id = create().get("id").asLong();

        // when
        final var result = mvc.perform(delete("/api/recipes/" + id).with(cook()));

        // then
        result.andExpect(status().isNoContent());
        mvc.perform(get("/api/recipes/" + id).with(cook())).andExpect(status().isNotFound());
        mvc.perform(get("/api/recipes").with(cook()))
                .andExpect(jsonPath("$[*].id", not(hasItem((int) id))));
    }

    @Test
    void givenRecipeRole_whenGettingSchema_thenFixedUnitsAndAisles() throws Exception {
        // given
        final var request = get("/api/recipes/schema").with(cook());

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$.categories").doesNotExist())
                .andExpect(jsonPath("$.shopCategories[*].id", hasItem("KUEHLREGAL")))
                .andExpect(jsonPath("$.units[?(@.id == 'ZEHE')].plural").value(contains("Zehen")));
    }

    @Test
    void givenTagOnSeveralRecipes_whenRenamingOntoAnExistingTag_thenMergedEverywhere() throws Exception {
        // given
        final var request = put("/api/recipes/tags").with(cook()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"from\": \"Kalt\", \"to\": \"vegetarisch\"}");

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isNoContent());
        mvc.perform(get("/api/recipes").with(cook()))
                .andExpect(jsonPath("$[*].tags[*]", not(hasItem("Kalt"))))
                .andExpect(jsonPath("$[?(@.title == 'Thunfisch-Couscous-Salat')].tags[*]", contains("Vegetarisch")))
                .andExpect(jsonPath("$[?(@.title == 'Mezze-Box mit Bohnensalat, Tzatziki und Brötchen')].tags[*]",
                        contains("Vegetarisch")));
    }

    @Test
    void givenTag_whenDeleting_thenGoneFromAllRecipes() throws Exception {
        // given
        final var request = delete("/api/recipes/tags").param("name", "Einfrierbar").with(cook());

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isNoContent());
        mvc.perform(get("/api/recipes").with(cook())).andExpect(jsonPath("$[*].tags[*]", not(hasItem("Einfrierbar"))));
    }

    @Test
    void givenCalorieRoleOnly_whenRenamingTag_thenForbidden() throws Exception {
        // given
        final var request = put("/api/recipes/tags").with(user("app-kalorien")).contentType(MediaType.APPLICATION_JSON)
                .content("{\"from\": \"Kalt\", \"to\": \"Sommer\"}");

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isForbidden());
    }

    private JsonNode create() throws Exception {
        final String body = mvc.perform(post("/api/recipes").with(cook())
                        .contentType(MediaType.APPLICATION_JSON).content(NEW_RECIPE))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return JSON.readTree(body);
    }

    private static String withVersion(final long version) {
        return NEW_RECIPE.replace("\"title\"", "\"version\": " + version + ", \"title\"");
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
