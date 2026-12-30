package homelab.calories;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

class OpenFoodFactsTest {

    private HttpServer server;
    private final AtomicReference<String> path = new AtomicReference<>();
    private final AtomicReference<String> userAgent = new AtomicReference<>();
    private int code;
    private String body;
    private OpenFoodFacts off;

    @BeforeEach
    void setUp() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            path.set(exchange.getRequestURI().toString());
            userAgent.set(exchange.getRequestHeaders().getFirst("User-Agent"));
            final byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(code, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        off = new OpenFoodFacts(HttpClient.newHttpClient(),
                "http://127.0.0.1:" + server.getAddress().getPort(), JsonMapper.builder().build());
    }

    @AfterEach
    void tearDown() {
        server.stop(0);
    }

    @Test
    void givenKnownProduct_whenLookingUp_thenDraftWithValuesPer100g() {
        // given
        code = 200;
        body = """
                {"status": 1, "product": {"product_name": "Salad", "product_name_de": "Salat Bowl", "brands": "X",
                 "nutriments": {"energy-kcal_100g": 95, "proteins_100g": "4,5", "fat_100g": 3.1,
                  "carbohydrates_100g": 11, "sugars_100g": -1, "salt_100g": 0.8}}}
                """;

        // when
        final FoodInput draft = off.lookup("4000000000017").orElseThrow();

        // then
        assertThat(path.get()).startsWith("/api/v2/product/4000000000017?fields=");
        assertThat(userAgent.get()).startsWith("homelab-portal/");
        assertThat(draft.name()).isEqualTo("Salat Bowl");
        assertThat(draft.barcode()).isEqualTo("4000000000017");
        assertThat(draft.kcal()).isEqualTo(95.0);
        assertThat(draft.protein()).isEqualTo(4.5);
        assertThat(draft.sugar()).isNull();
        assertThat(draft.fiber()).isNull();
    }

    @Test
    void givenOnlyKilojoules_whenLookingUp_thenKcalAreConverted() {
        // given
        code = 200;
        body = """
                {"status": 1, "product": {"product_name": "Brot", "nutriments": {"energy-kj_100g": 1000}}}
                """;

        // when
        final FoodInput draft = off.lookup("12345678").orElseThrow();

        // then
        assertThat(draft.kcal()).isEqualTo(239.0);
    }

    @Test
    void givenOnlyOldEnergyField_whenLookingUp_thenItCountsAsKilojoules() {
        // given
        code = 200;
        body = """
                {"status": 1, "product": {"product_name": "Keks", "nutriments": {"energy_100g": 2092}}}
                """;

        // when
        final FoodInput draft = off.lookup("12345678").orElseThrow();

        // then
        assertThat(draft.kcal()).isEqualTo(500.0);
    }

    @Test
    void givenHugeAnswer_whenLookingUp_thenEmpty() {
        // given
        code = 200;
        body = "{\"product\": {\"product_name\": \"" + "x".repeat(300 * 1024) + "\"}}";

        // when
        final var draft = off.lookup("4000000000017");

        // then
        assertThat(draft).isEmpty();
    }

    @Test
    void givenUnknownProduct_whenLookingUp_thenEmpty() {
        // given
        code = 404;
        body = """
                {"status": 0, "status_verbose": "product not found"}
                """;

        // when
        final var draft = off.lookup("4000000000017");

        // then
        assertThat(draft).isEmpty();
    }

    @Test
    void givenBrokenAnswer_whenLookingUp_thenEmpty() {
        // given
        code = 200;
        body = "<html>maintenance</html>";

        // when
        final var draft = off.lookup("4000000000017");

        // then
        assertThat(draft).isEmpty();
    }
}
