package homelab.calories;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Looks up a barcode in Open Food Facts, values per 100 g. Only the barcode leaves the Pi, no user data.
 */
@Component
public class OpenFoodFacts {

    private static final Logger log = LoggerFactory.getLogger(OpenFoodFacts.class);
    private static final Duration TIMEOUT = Duration.ofSeconds(5);
    private static final String FIELDS = "product_name_de,product_name,brands,nutriments";
    private static final double KJ_PER_KCAL = 4.184;

    private final HttpClient client;
    private final String baseUrl;
    private final JsonMapper json;

    @Autowired
    public OpenFoodFacts(final CaloriesProperties properties, final JsonMapper json) {
        this(HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NORMAL).build(),
                properties.offUrl(), json);
    }

    OpenFoodFacts(final HttpClient client, final String baseUrl, final JsonMapper json) {
        this.client = client;
        this.baseUrl = baseUrl;
        this.json = json;
    }

    /**
     * The product as a draft for an own food, empty if unknown, switched off or not reachable.
     */
    public Optional<FoodInput> lookup(final String barcode) {
        if (baseUrl == null || baseUrl.isBlank()) {
            return Optional.empty();
        }
        final HttpRequest request = HttpRequest.newBuilder(
                        URI.create(baseUrl + "/api/v2/product/" + barcode + "?fields=" + FIELDS))
                .timeout(TIMEOUT)
                .header("User-Agent", "homelab-portal/1.0 (self-hosted)")
                .header("Accept", "application/json")
                .GET()
                .build();
        try {
            final HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                return Optional.empty();
            }
            final JsonNode product = json.readTree(response.body()).path("product");
            return product.isObject() ? Optional.of(draft(barcode, product)) : Optional.empty();
        } catch (IOException | JacksonException e) {
            log.warn("open food facts lookup for {} failed: {}", barcode, e.getMessage());
            return Optional.empty();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Optional.empty();
        }
    }

    private static FoodInput draft(final String barcode, final JsonNode product) {
        final JsonNode n = product.path("nutriments");
        Double kcal = number(n, "energy-kcal_100g");
        final Double kj = number(n, "energy-kj_100g");
        if (kcal == null && kj != null) {
            kcal = Math.round(kj / KJ_PER_KCAL * 10) / 10.0;
        }
        return new FoodInput(name(product), barcode, kcal, number(n, "proteins_100g"), number(n, "fat_100g"),
                number(n, "carbohydrates_100g"), number(n, "sugars_100g"), number(n, "fiber_100g"),
                number(n, "salt_100g"), number(n, "saturated-fat_100g"));
    }

    private static String name(final JsonNode product) {
        for (final String field : new String[] {"product_name_de", "product_name", "brands"}) {
            final String value = product.path(field).asString("").strip();
            if (!value.isEmpty()) {
                return value.length() > 200 ? value.substring(0, 200) : value;
            }
        }
        return "";
    }

    // numbers sometimes come as strings, negative or broken values count as unknown
    private static Double number(final JsonNode nutriments, final String field) {
        final JsonNode node = nutriments.path(field);
        double value;
        if (node.isNumber()) {
            value = node.asDouble();
        } else if (node.isString()) {
            try {
                value = Double.parseDouble(node.asString().replace(',', '.'));
            } catch (NumberFormatException e) {
                return null;
            }
        } else {
            return null;
        }
        return Double.isFinite(value) && value >= 0 ? value : null;
    }
}
