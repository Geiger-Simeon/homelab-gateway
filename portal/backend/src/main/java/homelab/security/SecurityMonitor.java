package homelab.security;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import homelab.PortalProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Reads what homelab-security collected as root on the pi, like {@link homelab.system.SystemStatusReader} for the
 * system status. Logins go into the database, so a confirmed device stays confirmed when the log is gone.
 */
@Component
public class SecurityMonitor {

    private static final Logger log = LoggerFactory.getLogger(SecurityMonitor.class);
    private static final int MAX_BYTES = 512 * 1024;
    // logins.json is written every minute, vulnerabilities.json every hour
    private static final Duration LOGINS_MAX_AGE = Duration.ofMinutes(10);
    private static final Duration VULNERABILITIES_MAX_AGE = Duration.ofHours(3);

    private final LoginRegistry logins;
    private final JsonMapper json;
    private final Path dir;
    private final Clock clock;
    private Instant imported = Instant.EPOCH;

    @Autowired
    public SecurityMonitor(final PortalProperties properties, final LoginRegistry logins, final JsonMapper json) {
        this(properties.securityDir(), logins, json, Clock.systemUTC());
    }

    SecurityMonitor(final String dir, final LoginRegistry logins, final JsonMapper json, final Clock clock) {
        this.dir = dir == null || dir.isBlank() ? null : Path.of(dir);
        this.logins = logins;
        this.json = json;
        this.clock = clock;
    }

    /**
     * What /api/security returns.
     *
     * @param problems sources that couldn't be checked or whose file is missing or too old
     */
    public record Overview(List<Login> logins, List<Vulnerability> vulnerabilities, List<String> problems) {
    }

    @Scheduled(fixedDelay = 20_000)
    public synchronized void importLogins() {
        final Optional<LoginsFile> file = read("logins.json", LoginsFile.class);
        if (file.isEmpty() || !file.get().generatedAt().isAfter(imported)) {
            return;
        }
        file.get().logins().forEach(logins::record);
        logins.dropOldFailed();
        imported = file.get().generatedAt();
    }

    public Overview overview() {
        final Optional<LoginsFile> loginsFile = read("logins.json", LoginsFile.class);
        final Optional<VulnerabilitiesFile> vulnerabilities = read("vulnerabilities.json", VulnerabilitiesFile.class);
        final List<String> problems = new ArrayList<>();
        problems.addAll(problems("logins", loginsFile, LOGINS_MAX_AGE));
        problems.addAll(problems("vulnerabilities", vulnerabilities, VULNERABILITIES_MAX_AGE));
        return new Overview(logins.all(), vulnerabilities.map(VulnerabilitiesFile::vulnerabilities).orElse(List.of()),
                problems);
    }

    private List<String> problems(final String name, final Optional<? extends CollectedFile> file,
                                  final Duration maxAge) {
        if (file.isEmpty() || file.get().generatedAt().plus(maxAge).isBefore(clock.instant())) {
            return List.of(name);
        }
        return file.get().sources().stream()
                .filter(s -> s.state() == SourceState.State.FAIL)
                .map(s -> name + "." + s.id())
                .toList();
    }

    private <T extends CollectedFile> Optional<T> read(final String name, final Class<T> type) {
        final Path file = dir == null ? null : dir.resolve(name);
        if (file == null || !Files.isRegularFile(file)) {
            return Optional.empty();
        }
        try (InputStream in = Files.newInputStream(file)) {
            final byte[] content = in.readNBytes(MAX_BYTES + 1);
            if (content.length > MAX_BYTES) {
                log.warn("{} is larger than {} bytes, ignored", file, MAX_BYTES);
                return Optional.empty();
            }
            final T parsed = json.readValue(content, type);
            if (parsed == null || !parsed.complete()) {
                log.warn("{} ignored, fields are missing", file);
                return Optional.empty();
            }
            return Optional.of(parsed);
        } catch (final IOException | RuntimeException e) {
            log.warn("can't read {}: {}", file, e.toString());
            return Optional.empty();
        }
    }
}
