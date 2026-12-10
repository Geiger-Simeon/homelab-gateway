package homelab.recipes;

import java.util.List;

import homelab.auth.SecurityConfig;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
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
        mvc.perform(post("/api/shopping").with(user("a")).contentType(MediaType.APPLICATION_JSON).content(ADD_PASTA))
                .andExpect(status().isOk());

        mvc.perform(post("/api/shopping").with(user("a")).contentType(MediaType.APPLICATION_JSON).content(ADD_SAUCE))
                .andExpect(status().isOk())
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
        final String body = mvc.perform(post("/api/shopping").with(user("a"))
                        .contentType(MediaType.APPLICATION_JSON).content(ADD_PASTA))
                .andReturn().getResponse().getContentAsString();
        final long id = JsonMapper.builder().build().readTree(body).get("items").get(0).get("id").asLong();

        mvc.perform(get("/api/shopping").with(user("b"))).andExpect(jsonPath("$.items", hasSize(0)));
        mvc.perform(patch("/api/shopping/items/" + id).with(user("b"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"done\": true}"))
                .andExpect(status().isNotFound());
        mvc.perform(delete("/api/shopping/items/" + id).with(user("b"))).andExpect(status().isNotFound());
    }

    @Test
    void givenTickedItems_whenClearingDone_thenOnlyOpenItemsStay() throws Exception {
        final String body = mvc.perform(post("/api/shopping").with(user("a"))
                        .contentType(MediaType.APPLICATION_JSON).content(ADD_PASTA))
                .andReturn().getResponse().getContentAsString();
        final long id = JsonMapper.builder().build().readTree(body).get("items").get(0).get("id").asLong();

        mvc.perform(patch("/api/shopping/items/" + id).with(user("a"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"done\": true}"))
                .andExpect(status().isNoContent());

        mvc.perform(delete("/api/shopping").param("done", "true").with(user("a")))
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.sources", hasSize(1)));

        mvc.perform(delete("/api/shopping").with(user("a")))
                .andExpect(jsonPath("$.items", hasSize(0)))
                .andExpect(jsonPath("$.sources", hasSize(0)));
    }

    @Test
    void givenCalorieRoleOnly_whenUsingShoppingList_thenForbidden() throws Exception {
        mvc.perform(get("/api/shopping").with(jwtWith("a", "app-kalorien"))).andExpect(status().isForbidden());
    }

    @Test
    void givenNoSavedFilters_whenGettingFilters_thenDefaults() throws Exception {
        mvc.perform(get("/api/recipes/filters").with(user("a")))
                .andExpect(jsonPath("$.filters", hasSize(2)))
                .andExpect(jsonPath("$.filters[0].name").value("Mittagessen"))
                .andExpect(jsonPath("$.filters[0].kcalMin").value(500));
    }

    @Test
    void givenSavedEmptyFilters_whenGettingFilters_thenStaysEmptyAndOtherUsersKeepDefaults() throws Exception {
        mvc.perform(put("/api/recipes/filters").with(user("a"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"filters\": []}"))
                .andExpect(status().isOk());

        mvc.perform(get("/api/recipes/filters").with(user("a"))).andExpect(jsonPath("$.filters", hasSize(0)));
        mvc.perform(get("/api/recipes/filters").with(user("b"))).andExpect(jsonPath("$.filters", hasSize(2)));
    }

    @Test
    void givenInvertedRange_whenSavingFilters_thenBadRequest() throws Exception {
        mvc.perform(put("/api/recipes/filters").with(user("a")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"filters\": [{\"name\": \"X\", \"kcalMin\": 800, \"kcalMax\": 500}]}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void givenJpeg_whenUploadingPhoto_thenServedWithVersionAndRemovable() throws Exception {
        mvc.perform(put("/api/recipes/1/photo").with(user("a")).contentType(MediaType.IMAGE_JPEG).content(JPEG))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.photoVersion").value(1));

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
    void givenNonImageBytes_whenUploadingPhoto_thenBadRequest() throws Exception {
        mvc.perform(put("/api/recipes/1/photo").with(user("a")).contentType(MediaType.IMAGE_JPEG)
                        .content("<svg onload=alert(1)>....".getBytes()))
                .andExpect(status().isBadRequest());
    }

    @Test
    void givenUnknownRecipe_whenUploadingPhoto_thenNotFound() throws Exception {
        mvc.perform(put("/api/recipes/999999/photo").with(user("a")).contentType(MediaType.IMAGE_JPEG).content(JPEG))
                .andExpect(status().isNotFound());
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
