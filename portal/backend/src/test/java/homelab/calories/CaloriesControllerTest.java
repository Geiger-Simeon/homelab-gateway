package homelab.calories;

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
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "portal.auth.tenant-id=11111111-1111-1111-1111-111111111111",
        "portal.auth.client-id=22222222-2222-2222-2222-222222222222"
})
class CaloriesControllerTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JsonMapper json;

    // every test gets its own user, so the shared in-memory database needs no cleanup
    private static int users;

    private static JwtRequestPostProcessor user(final String oid, final String... roles) {
        return jwt()
                .jwt(j -> j
                        .subject("sub-" + oid)
                        .claim("oid", oid)
                        .claim("name", "Max Mustermann")
                        .claim(SecurityConfig.ROLES_CLAIM, List.of(roles)))
                .authorities(SecurityConfig.rolesConverter());
    }

    private static JwtRequestPostProcessor someone() {
        return user("user-" + (++users), "app-kalorien");
    }

    private ResultActions send(final org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder req,
                               final JwtRequestPostProcessor who, final Object body) throws Exception {
        return mvc.perform(req.with(who).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body)));
    }

    private long firstFoodId(final JwtRequestPostProcessor who, final String q) throws Exception {
        final String body = mvc.perform(get("/api/calories/foods").param("q", q).with(who))
                .andReturn().getResponse().getContentAsString();
        return Long.parseLong(json.readTree(body).get(0).get("ref").asString());
    }

    @Test
    void givenNoToken_whenGettingADay_thenUnauthorized() throws Exception {
        // given
        final var request = get("/api/calories/days/2026-12-10");

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isUnauthorized());
    }

    @Test
    void givenOtherRoleOnly_whenGettingADay_thenForbidden() throws Exception {
        // given
        final var request = get("/api/calories/days/2026-12-10").with(user("x", "app-nextcloud"));

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isForbidden());
    }

    @Test
    void givenCompoundWord_whenSearching_thenBlsFoodFirst() throws Exception {
        // given
        final var request = get("/api/calories/foods").param("q", "haferflocken").with(someone());

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("Hafer Flocken"))
                .andExpect(jsonPath("$[0].kind").value("FOOD"))
                .andExpect(jsonPath("$[0].unit").value("GRAM"))
                .andExpect(jsonPath("$[0].nutrients.kcal").value(348.0));
    }

    @Test
    void givenSynonym_whenSearching_thenBlsNameIsFound() throws Exception {
        // given
        final var request = get("/api/calories/foods").param("q", "Magerquark").with(someone());

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(jsonPath("$[0].name", startsWith("Speisequark Magerstufe")));
    }

    @Test
    void givenFoodEntry_whenGettingTheDay_thenTotalsForTheAmount() throws Exception {
        // given
        final var me = someone();
        final long oats = firstFoodId(me, "haferflocken");
        send(post("/api/calories/entries"), me, new NewEntry(
                java.time.LocalDate.parse("2026-12-10"), Meal.BREAKFAST, EntryKind.FOOD, String.valueOf(oats),
                50.0, null, null)).andExpect(status().isCreated());

        // when
        final var result = mvc.perform(get("/api/calories/days/2026-12-10").with(me));

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$.entries", hasSize(1)))
                .andExpect(jsonPath("$.entries[0].name").value("Hafer Flocken"))
                .andExpect(jsonPath("$.entries[0].total.kcal").value(174.0))
                .andExpect(jsonPath("$.total.kcal").value(174.0))
                .andExpect(jsonPath("$.total.protein").value(6.6))
                .andExpect(jsonPath("$.withoutKcal").value(0));
    }

    @Test
    void givenRecipeEntryWithoutKcal_whenGettingTheDay_thenCountedAsWithoutKcal() throws Exception {
        // given
        final var me = someone();
        send(post("/api/calories/entries"), me, new NewEntry(
                java.time.LocalDate.parse("2026-12-10"), Meal.LUNCH, EntryKind.RECIPE, "42", 1.5, "Linsen-Bolognese",
                new Nutrients(null, 38.0, null, null, null, null, null, null))).andExpect(status().isCreated());

        // when
        final var result = mvc.perform(get("/api/calories/days/2026-12-10").with(me));

        // then
        result.andExpect(jsonPath("$.entries[0].unit").value("PORTION"))
                .andExpect(jsonPath("$.entries[0].total.protein").value(57.0))
                .andExpect(jsonPath("$.withoutKcal").value(1));
    }

    @Test
    void givenRecipeEntryWithoutName_whenAdding_thenBadRequest() throws Exception {
        // given
        final var body = new NewEntry(java.time.LocalDate.parse("2026-12-10"), Meal.LUNCH, EntryKind.RECIPE, "42",
                1.0, null, null);

        // when
        final var result = send(post("/api/calories/entries"), someone(), body);

        // then
        result.andExpect(status().isBadRequest());
    }

    @Test
    void givenEntryOfAnotherUser_whenChangingOrReading_thenNotVisible() throws Exception {
        // given
        final var owner = someone();
        final var other = someone();
        final long oats = firstFoodId(owner, "haferflocken");
        final String created = send(post("/api/calories/entries"), owner, new NewEntry(
                java.time.LocalDate.parse("2026-12-11"), Meal.BREAKFAST, EntryKind.FOOD, String.valueOf(oats),
                50.0, null, null)).andReturn().getResponse().getContentAsString();
        final long id = json.readTree(created).get("id").asLong();

        // when
        final var change = send(patch("/api/calories/entries/" + id), other, new EntryChange(80.0, Meal.SNACK));
        final var day = mvc.perform(get("/api/calories/days/2026-12-11").with(other));

        // then
        change.andExpect(status().isNotFound());
        day.andExpect(jsonPath("$.entries", hasSize(0)));
    }

    @Test
    void givenEntry_whenChangingAndDeleting_thenDayFollows() throws Exception {
        // given
        final var me = someone();
        final long oats = firstFoodId(me, "haferflocken");
        final String created = send(post("/api/calories/entries"), me, new NewEntry(
                java.time.LocalDate.parse("2026-12-12"), Meal.BREAKFAST, EntryKind.FOOD, String.valueOf(oats),
                50.0, null, null)).andReturn().getResponse().getContentAsString();
        final long id = json.readTree(created).get("id").asLong();

        // when
        final var changed = send(patch("/api/calories/entries/" + id), me, new EntryChange(100.0, Meal.SNACK));
        final var deleted = mvc.perform(delete("/api/calories/entries/" + id).with(me).with(csrf()));

        // then
        changed.andExpect(jsonPath("$.meal").value("SNACK")).andExpect(jsonPath("$.total.kcal").value(348.0));
        deleted.andExpect(status().isNoContent());
        mvc.perform(get("/api/calories/days/2026-12-12").with(me)).andExpect(jsonPath("$.entries", hasSize(0)));
    }

    @Test
    void givenOwnFoodWithBarcode_whenSearchingTheDigits_thenOnlyForTheOwner() throws Exception {
        // given
        final var me = someone();
        final var other = someone();
        send(post("/api/calories/foods"), me, new FoodInput("Skyr Natur", "4001234567890", 63.0, 11.0, 0.2, 4.0,
                4.0, null, 0.1, null)).andExpect(status().isCreated());

        // when
        final var mine = mvc.perform(get("/api/calories/foods").param("q", "4001234567890").with(me));
        final var theirs = mvc.perform(get("/api/calories/foods").param("q", "4001234567890").with(other));
        final var byName = mvc.perform(get("/api/calories/foods").param("q", "skyr").with(me));

        // then
        mine.andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].source").value("CUSTOM"));
        theirs.andExpect(jsonPath("$", hasSize(0)));
        // own foods rank before the BLS skyr
        byName.andExpect(jsonPath("$[0].name").value("Skyr Natur"));
    }

    @Test
    void givenSameBarcodeTwice_whenCreating_thenConflict() throws Exception {
        // given
        final var me = someone();
        final var food = new FoodInput("Riegel", "40012345", 400.0, null, null, null, null, null, null, null);
        send(post("/api/calories/foods"), me, food).andExpect(status().isCreated());

        // when
        final var result = send(post("/api/calories/foods"), me, food);

        // then
        result.andExpect(status().isConflict());
    }

    @Test
    void givenFoodWithoutKcal_whenCreating_thenBadRequest() throws Exception {
        // given
        final var food = new FoodInput("Riegel", null, null, null, null, null, null, null, null, null);

        // when
        final var result = send(post("/api/calories/foods"), someone(), food);

        // then
        result.andExpect(status().isBadRequest());
    }

    @Test
    void givenSavedMeal_whenApplyingToAnotherDay_thenEntriesAreCopied() throws Exception {
        // given
        final var me = someone();
        final long oats = firstFoodId(me, "haferflocken");
        final long milk = firstFoodId(me, "vollmilch");
        for (final long[] item : new long[][]{{oats, 60}, {milk, 200}}) {
            send(post("/api/calories/entries"), me, new NewEntry(java.time.LocalDate.parse("2026-12-01"),
                    Meal.BREAKFAST, EntryKind.FOOD, String.valueOf(item[0]), (double) item[1], null, null));
        }
        final String saved = send(post("/api/calories/templates"), me,
                new NewTemplate("Frühstück", java.time.LocalDate.parse("2026-12-01"), Meal.BREAKFAST))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andReturn().getResponse().getContentAsString();
        final long id = json.readTree(saved).get("id").asLong();

        // when
        final var applied = send(post("/api/calories/templates/" + id + "/apply"), me,
                new ApplyTemplate(java.time.LocalDate.parse("2026-12-02"), Meal.SNACK));

        // then
        applied.andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(2)));
        mvc.perform(get("/api/calories/days/2026-12-02").with(me))
                .andExpect(jsonPath("$.entries", hasSize(2)))
                .andExpect(jsonPath("$.entries[0].meal").value("SNACK"))
                .andExpect(jsonPath("$.total.kcal").value(332.8));
    }

    @Test
    void givenEmptyMeal_whenSavingAsTemplate_thenBadRequest() throws Exception {
        // given
        final var body = new NewTemplate("Leer", java.time.LocalDate.parse("2026-12-01"), Meal.DINNER);

        // when
        final var result = send(post("/api/calories/templates"), someone(), body);

        // then
        result.andExpect(status().isBadRequest());
    }

    @Test
    void givenGoals_whenSavingAndReadingTheDay_thenGoalsAreIncluded() throws Exception {
        // given
        final var me = someone();
        send(put("/api/calories/goals"), me, new GoalsView(2300, 160, null, null)).andExpect(status().isOk());

        // when
        final var result = mvc.perform(get("/api/calories/days/2026-12-10").with(me));

        // then
        result.andExpect(jsonPath("$.goals.kcal").value(2300))
                .andExpect(jsonPath("$.goals.protein").value(160))
                .andExpect(jsonPath("$.goals.fat").doesNotExist());
    }

    @Test
    void givenEntriesOnTwoDays_whenGettingAWeek_thenOneRowPerDay() throws Exception {
        // given
        final var me = someone();
        final long oats = firstFoodId(me, "haferflocken");
        send(post("/api/calories/entries"), me, new NewEntry(java.time.LocalDate.parse("2026-12-05"),
                Meal.BREAKFAST, EntryKind.FOOD, String.valueOf(oats), 100.0, null, null));

        // when
        final var result = mvc.perform(get("/api/calories/days")
                .param("from", "2026-12-01").param("to", "2026-12-07").with(me));

        // then
        result.andExpect(jsonPath("$", hasSize(7)))
                .andExpect(jsonPath("$[4].date").value("2026-12-05"))
                .andExpect(jsonPath("$[4].kcal").value(348.0))
                .andExpect(jsonPath("$[4].entries").value(1))
                .andExpect(jsonPath("$[0].entries").value(0));
    }

    @Test
    void givenTooLongRange_whenGettingDays_thenBadRequest() throws Exception {
        // given
        final var request = get("/api/calories/days").param("from", "2026-01-01").param("to", "2026-12-31")
                .with(someone());

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isBadRequest());
    }

    @Test
    void givenUsedFoods_whenGettingRecent_thenNewestFirstAndOnce() throws Exception {
        // given
        final var me = someone();
        final long oats = firstFoodId(me, "haferflocken");
        final long apple = firstFoodId(me, "apfel");
        for (final long id : new long[]{oats, apple, oats}) {
            send(post("/api/calories/entries"), me, new NewEntry(java.time.LocalDate.parse("2026-12-03"),
                    Meal.SNACK, EntryKind.FOOD, String.valueOf(id), 100.0, null, null));
        }

        // when
        final var result = mvc.perform(get("/api/calories/foods/recent").with(me));

        // then
        result.andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].name").value("Hafer Flocken"))
                .andExpect(jsonPath("$[1].name").value("Apfel roh"));
    }

    @Test
    void givenRecipeRoleOnly_whenGettingADay_thenForbidden() throws Exception {
        // given
        final var request = get("/api/calories/days/2026-12-10").with(user("x", "app-rezepte"));

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isForbidden());
    }

    @Test
    void givenLoggedOwnFood_whenChangingTheFood_thenTheEntryKeepsItsSnapshot() throws Exception {
        // given
        final var me = someone();
        final String food = send(post("/api/calories/foods"), me, new FoodInput("Müsliriegel", null, 400.0, null,
                null, null, null, null, null, null)).andReturn().getResponse().getContentAsString();
        final String foodId = json.readTree(food).get("ref").asString();
        send(post("/api/calories/entries"), me, new NewEntry(java.time.LocalDate.parse("2026-12-03"),
                Meal.SNACK, EntryKind.FOOD, foodId, 50.0, null, null)).andExpect(status().isCreated());

        // when
        final var changed = send(put("/api/calories/foods/" + foodId), me, new FoodInput("Nussriegel", null,
                500.0, null, null, null, null, null, null, null));

        // then
        changed.andExpect(status().isOk());
        mvc.perform(get("/api/calories/days/2026-12-03").with(me))
                .andExpect(jsonPath("$.entries[0].name").value("Müsliriegel"))
                .andExpect(jsonPath("$.total.kcal").value(200.0));
    }

    @Test
    void givenOwnFoodOfAnotherUser_whenChangingDeletingOrLogging_thenNotFound() throws Exception {
        // given
        final var owner = someone();
        final var other = someone();
        final String food = send(post("/api/calories/foods"), owner, new FoodInput("Müsliriegel", null, 400.0,
                null, null, null, null, null, null, null)).andReturn().getResponse().getContentAsString();
        final String foodId = json.readTree(food).get("ref").asString();

        // when
        final var changed = send(put("/api/calories/foods/" + foodId), other, new FoodInput("Fremd", null, 1.0,
                null, null, null, null, null, null, null));
        final var deleted = mvc.perform(delete("/api/calories/foods/" + foodId).with(other).with(csrf()));
        final var logged = send(post("/api/calories/entries"), other, new NewEntry(
                java.time.LocalDate.parse("2026-12-03"), Meal.SNACK, EntryKind.FOOD, foodId, 50.0, null, null));

        // then
        changed.andExpect(status().isNotFound());
        deleted.andExpect(status().isNotFound());
        logged.andExpect(status().isNotFound());
        mvc.perform(get("/api/calories/foods/own").with(owner))
                .andExpect(jsonPath("$[0].name").value("Müsliriegel"));
    }

    @Test
    void givenTemplateOfAnotherUser_whenApplyingOrDeleting_thenNothingHappens() throws Exception {
        // given
        final var owner = someone();
        final var other = someone();
        final long oats = firstFoodId(owner, "haferflocken");
        send(post("/api/calories/entries"), owner, new NewEntry(java.time.LocalDate.parse("2026-12-04"),
                Meal.BREAKFAST, EntryKind.FOOD, String.valueOf(oats), 60.0, null, null));
        final String saved = send(post("/api/calories/templates"), owner,
                new NewTemplate("Frühstück", java.time.LocalDate.parse("2026-12-04"), Meal.BREAKFAST))
                .andReturn().getResponse().getContentAsString();
        final long id = json.readTree(saved).get("id").asLong();

        // when
        final var applied = send(post("/api/calories/templates/" + id + "/apply"), other,
                new ApplyTemplate(java.time.LocalDate.parse("2026-12-05"), Meal.SNACK));
        mvc.perform(delete("/api/calories/templates/" + id).with(other).with(csrf()));

        // then
        applied.andExpect(status().isNotFound());
        mvc.perform(get("/api/calories/days/2026-12-05").with(other)).andExpect(jsonPath("$.entries", hasSize(0)));
        mvc.perform(get("/api/calories/templates").with(owner)).andExpect(jsonPath("$", hasSize(1)));
    }

    @Test
    void givenLookupSwitchedOff_whenLookingUpABarcode_thenNoContent() throws Exception {
        // given: off-url is empty in the test config
        final var request = get("/api/calories/foods/lookup/4000000000017").with(someone());

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isNoContent());
    }

    @Test
    void givenNoBarcode_whenLookingUp_thenBadRequest() throws Exception {
        // given
        final var request = get("/api/calories/foods/lookup/salat").with(someone());

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isBadRequest());
    }
}
