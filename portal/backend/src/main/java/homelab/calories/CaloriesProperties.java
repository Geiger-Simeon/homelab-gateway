package homelab.calories;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param blsFile BLS 4.0 export (xlsx or csv), imported on start when it changed
 */
@ConfigurationProperties(prefix = "portal.calories")
public record CaloriesProperties(String blsFile) {
}
