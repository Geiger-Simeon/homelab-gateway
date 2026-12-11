package homelab.recipes;

import java.nio.charset.StandardCharsets;
import java.util.List;

import homelab.auth.SecurityConfig;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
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
class ShoppingAndExtrasTest {

    private static final byte[] JPEG = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, (byte) 0xe0, 0, 16, 'J', 'F', 'I', 'F', 0, 1, 1};

    private static final String ADD_PASTA = """
            {"recipeTitle": "Nudeln", "servings": 2, "lines": [
              {"name": "Zwiebel", "unit": "STUECK", "amount": 1, "shopCategory": "OBST_GEMUESE"},
              {"name": "Knoblauch", "unit": "ZEHE", "amount": 1, "amountMax": 2},
              {"name": "Salz"}
            ]}""";

    private static final String ADD_SAUCE = """
            {"recipeTitle": "Sauce", "servings": 4, "lines": [
              {"name": "zwiebel", "unit": "STUECK", "amount": 2},
              {"name": "Knoblauch", "unit": "ZEHE", "amount": 2},
              {"name": "Salz"}
            ]}""";

    @Autowired
    MockMvc mvc;

    // the test transaction spans all requests; photos are written with plain JDBC, so drop cached entities
    @Autowired
    EntityManager em;

    @Test
    void givenTwoRecipes_whenAddingToShoppingList_thenSameIngredientsAddUp() throws Exception {
        // given
        add("a", ADD_PASTA);

        // when
        final var result = mvc.perform(post("/api/shopping").with(user("a"))
                .contentType(MediaType.APPLICATION_JSON).content(ADD_SAUCE));

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(3)))
                .andExpect(jsonPath("$.items[0].name").value("Zwiebel"))
                .andExpect(jsonPath("$.items[0].amount").value(3))
                .andExpect(jsonPath("$.items[0].shopCategory").value("OBST_GEMUESE"))
                .andExpect(jsonPath("$.items[1].amount").value(3))
                .andExpect(jsonPath("$.items[1].amountMax").value(4))
                .andExpect(jsonPath("$.items[2].amount").doesNotExist())
                .andExpect(jsonPath("$.sources", hasSize(2)));
    }

    @Test
    void givenOtherUsersList_whenReadingOrChanging_thenNotVisible() throws Exception {
        // given
        final long id = add("a", ADD_PASTA);

        // when
        final var read = mvc.perform(get("/api/shopping").with(user("b")));
        final var tick = mvc.perform(patch("/api/shopping/items/" + id).with(user("b"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"done\": true}"));
        final var remove = mvc.perform(delete("/api/shopping/items/" + id).with(user("b")));

        // then
        read.andExpect(jsonPath("$.items", hasSize(0)));
        tick.andExpect(status().isNotFound());
        remove.andExpect(status().isNotFound());
    }

    @Test
    void givenTickedItem_whenClearingDoneThenAll_thenOpenItemsStayUntilAllCleared() throws Exception {
        // given
        final long id = add("a", ADD_PASTA);
        mvc.perform(patch("/api/shopping/items/" + id).with(user("a"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"done\": true}"))
                .andExpect(status().isNoContent());

        // when
        final var clearDone = mvc.perform(delete("/api/shopping").param("done", "true").with(user("a")));
        final var clearAll = mvc.perform(delete("/api/shopping").with(user("a")));

        // then
        clearDone.andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.sources", hasSize(1)));
        clearAll.andExpect(jsonPath("$.items", hasSize(0)))
                .andExpect(jsonPath("$.sources", hasSize(0)));
    }

    @Test
    void givenCalorieRoleOnly_whenUsingShoppingList_thenForbidden() throws Exception {
        // given
        final var request = get("/api/shopping").with(jwtWith("a", "app-kalorien"));

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isForbidden());
    }

    @Test
    void givenNoSavedFilters_whenGettingFilters_thenDefaults() throws Exception {
        // given
        final var request = get("/api/recipes/filters").with(user("a"));

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(jsonPath("$.filters", hasSize(2)))
                .andExpect(jsonPath("$.filters[0].name").value("Mittagessen"))
                .andExpect(jsonPath("$.filters[0].kcalMin").value(500));
    }

    @Test
    void givenSavedEmptyFilters_whenGettingFilters_thenStaysEmptyAndOtherUsersKeepDefaults() throws Exception {
        // given
        mvc.perform(put("/api/recipes/filters").with(user("a"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"filters\": []}"))
                .andExpect(status().isOk());

        // when
        final var own = mvc.perform(get("/api/recipes/filters").with(user("a")));
        final var other = mvc.perform(get("/api/recipes/filters").with(user("b")));

        // then
        own.andExpect(jsonPath("$.filters", hasSize(0)));
        other.andExpect(jsonPath("$.filters", hasSize(2)));
    }

    @Test
    void givenInvertedRange_whenSavingFilters_thenBadRequest() throws Exception {
        // given
        final var request = put("/api/recipes/filters").with(user("a")).contentType(MediaType.APPLICATION_JSON)
                .content("{\"filters\": [{\"name\": \"X\", \"kcalMin\": 800, \"kcalMax\": 500}]}");

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isBadRequest());
    }

    @Test
    void givenJpeg_whenUploadingPhoto_thenServedWithVersionAndRemovable() throws Exception {
        // given
        final var upload = put("/api/recipes/1/photo").with(user("a")).contentType(MediaType.IMAGE_JPEG).content(JPEG);

        // when
        final var result = mvc.perform(upload);

        // then
        result.andExpect(status().isOk()).andExpect(jsonPath("$.photoVersion").value(1));
        mvc.perform(get("/api/recipes/1/photo").with(user("a")))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "image/jpeg"))
                .andExpect(content().bytes(JPEG));
        em.clear();
        mvc.perform(get("/api/recipes/1").with(user("a"))).andExpect(jsonPath("$.photoVersion").value(1));

        mvc.perform(delete("/api/recipes/1/photo").with(user("a"))).andExpect(status().isNoContent());
        mvc.perform(get("/api/recipes/1/photo").with(user("a"))).andExpect(status().isNotFound());
        em.clear();
        mvc.perform(get("/api/recipes/1").with(user("a"))).andExpect(jsonPath("$.photoVersion").doesNotExist());
    }

    @Test
    void givenDeletedPhoto_whenUploadingAgain_thenNewVersionAndNewUrl() throws Exception {
        // given
        mvc.perform(put("/api/recipes/1/photo").with(user("a")).contentType(MediaType.IMAGE_JPEG).content(JPEG))
                .andExpect(jsonPath("$.photoVersion").value(1));
        mvc.perform(delete("/api/recipes/1/photo").with(user("a"))).andExpect(status().isNoContent());

        // when
        final var result = mvc.perform(put("/api/recipes/1/photo").with(user("a"))
                .contentType(MediaType.IMAGE_JPEG).content(JPEG));

        // then
        result.andExpect(status().isOk()).andExpect(jsonPath("$.photoVersion").value(2));
        em.clear();
        mvc.perform(get("/api/recipes/1").with(user("a"))).andExpect(jsonPath("$.photoVersion").value(2));
    }

    @ParameterizedTest
    @CsvSource({
            "PUT, /api/recipes/1",
            "DELETE, /api/recipes/1",
            "PUT, /api/recipes/1/photo",
            "DELETE, /api/recipes/1/photo",
            "PUT, /api/recipes/filters"
    })
    void givenCalorieRoleOnly_whenChangingRecipesPhotosOrFilters_thenForbidden(final String method, final String path)
            throws Exception {
        // given
        final var request = request(HttpMethod.valueOf(method), path).with(jwtWith("a", "app-kalorien"))
                .contentType(MediaType.APPLICATION_JSON).content("{}");

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isForbidden());
    }

    @Test
    void givenNonImageBytes_whenUploadingPhoto_thenBadRequest() throws Exception {
        // given
        final var request = put("/api/recipes/1/photo").with(user("a")).contentType(MediaType.IMAGE_JPEG)
                .content("<svg onload=alert(1)>....".getBytes(StandardCharsets.UTF_8));

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isBadRequest());
    }

    @Test
    void givenUnknownRecipe_whenUploadingPhoto_thenNotFound() throws Exception {
        // given
        final var request = put("/api/recipes/999999/photo").with(user("a")).contentType(MediaType.IMAGE_JPEG)
                .content(JPEG);

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isNotFound());
    }

    // returns the id of the first item on the list
    private long add(final String oid, final String body) throws Exception {
        final String response = mvc.perform(post("/api/shopping").with(user(oid))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return JsonMapper.builder().build().readTree(response).get("items").get(0).get("id").asLong();
    }

    private static JwtRequestPostProcessor user(final String oid) {
        return jwtWith(oid, SecurityConfig.RECIPES_ROLE);
    }

    private static JwtRequestPostProcessor jwtWith(final String oid, final String... roles) {
        return jwt()
                .jwt(j -> j.subject("sub-" + oid).claim("oid", oid).claim(SecurityConfig.ROLES_CLAIM, List.of(roles)))
                .authorities(SecurityConfig.rolesConverter());
    }
}
