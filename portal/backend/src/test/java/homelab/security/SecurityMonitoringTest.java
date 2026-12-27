package homelab.security;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;

import homelab.auth.SecurityConfig;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "portal.auth.tenant-id=00000000-0000-0000-0000-000000000000",
        "portal.auth.client-id=11111111-1111-1111-1111-111111111111"
})
class SecurityMonitoringTest {

    private static final String FIREFOX = "Mozilla/5.0 (Windows NT 10.0; rv:150.0) Gecko/20100101 Firefox/150.0";
    private static final String HOME = "203.0.113.5";

    @TempDir
    static Path dir;

    @DynamicPropertySource
    static void dir(final DynamicPropertyRegistry registry) {
        registry.add("portal.security-dir", dir::toString);
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    SecurityMonitor monitor;

    // every file is newer than the one before, otherwise it isn't read again; the monitor lives as long as the class
    private static Instant generatedAt = Instant.now().truncatedTo(ChronoUnit.SECONDS);

    @BeforeEach
    void reset() throws IOException {
        jdbc.sql("DELETE FROM security_login").update();
        Files.deleteIfExists(dir.resolve("logins.json"));
        Files.deleteIfExists(dir.resolve("vulnerabilities.json"));
    }

    private static JwtRequestPostProcessor admin() {
        return jwt().jwt(j -> j.claim("oid", "user-1").claim("preferred_username", "max@homelab.test")
                        .claim("roles", List.of("portal-admin")))
                .authorities(token -> SecurityConfig.rolesConverter().convert(token));
    }

    private static MockHttpServletRequestBuilder from(final MockHttpServletRequestBuilder request, final String ip,
                                                      final Cookie device) {
        request.with(admin()).header("X-Real-IP", ip).header("User-Agent", FIREFOX);
        return device == null ? request : request.cookie(device);
    }

    /** opens the portal without a cookie and returns the one it sets */
    private Cookie newDevice(final String ip) throws Exception {
        final String cookie = mvc.perform(from(get("/api/me"), ip, null)).andReturn().getResponse()
                .getHeader("Set-Cookie");
        return new Cookie(DeviceFilter.COOKIE, cookie.substring(cookie.indexOf('=') + 1, cookie.indexOf(';')));
    }

    private long idOf(final String ip) {
        return jdbc.sql("SELECT id FROM security_login WHERE ip = ?").param(ip).query(Long.class).single();
    }

    private void importLogin(final String result, final String day, final String account, final String ip,
                             final String userAgent, final int attempts) throws IOException {
        generatedAt = generatedAt.plusSeconds(1);
        Files.writeString(dir.resolve("logins.json"), """
                {"generatedAt":"%s","sources":[{"id":"nextcloud","state":"OK"},{"id":"nginx","state":"FAIL"}],"logins":[
                  {"day":"%s","service":"NEXTCLOUD","result":"%s","account":"%s","ip":"%s","userAgent":"%s",
                   "attempts":%d,"first":"%s","last":"%s"}]}""".formatted(generatedAt, day, result, account, ip,
                userAgent, attempts, generatedAt, generatedAt));
        monitor.importLogins();
    }

    @Test
    void givenFirstDevice_whenOpeningThePortal_thenItIsConfirmedAndGetsACookie() throws Exception {
        // given
        final var request = from(get("/api/me"), HOME, null);

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(header().string("Set-Cookie", containsString("__Host-hl_device=")))
                .andExpect(header().string("Set-Cookie", containsString("HttpOnly")))
                .andExpect(header().string("Set-Cookie", containsString("Secure")));
        mvc.perform(from(get("/api/security"), HOME, null))
                .andExpect(jsonPath("$.logins", hasSize(1)))
                .andExpect(jsonPath("$.logins[0].confirmed").value(true))
                .andExpect(jsonPath("$.logins[0].account").value("max@homelab.test"));
    }

    @Test
    void givenKnownDevice_whenItsAddressChanges_thenNoNewLogin() throws Exception {
        // given
        final Cookie device = newDevice(HOME);

        // when
        final var result = mvc.perform(from(get("/api/security"), "198.51.100.1", device));

        // then
        result.andExpect(jsonPath("$.logins", hasSize(1)))
                .andExpect(jsonPath("$.logins[0].ip").value("198.51.100.1"));
    }

    @Test
    void givenUnknownDevice_whenConfirmingItself_thenForbiddenAndStillOpen() throws Exception {
        // given
        newDevice(HOME);
        final Cookie intruder = newDevice("198.51.100.66");

        // when
        final var result = mvc.perform(from(
                post("/api/security/logins/" + idOf("198.51.100.66") + "/confirm"), "198.51.100.66", intruder));

        // then
        result.andExpect(status().isForbidden());
        mvc.perform(from(get("/api/security"), "198.51.100.66", intruder))
                .andExpect(jsonPath("$.logins[0].ip").value("198.51.100.66"))
                .andExpect(jsonPath("$.logins[0].confirmed").value(false));
    }

    @Test
    void givenUnknownDevice_whenConfirmedFromAKnownOne_thenItIsConfirmed() throws Exception {
        // given
        final Cookie known = newDevice(HOME);
        newDevice("198.51.100.66");

        // when
        final var result = mvc.perform(from(
                post("/api/security/logins/" + idOf("198.51.100.66") + "/confirm"), HOME, known));

        // then
        result.andExpect(status().isNoContent());
        mvc.perform(from(get("/api/security"), HOME, known))
                .andExpect(jsonPath("$.logins[*].confirmed", contains(true, true)));
    }

    @Test
    void givenNoAdminRole_whenCallingSecurity_thenForbiddenButTheDeviceIsRegistered() throws Exception {
        // given
        final var request = get("/api/security").header("X-Real-IP", HOME)
                .with(jwt().jwt(j -> j.claim("oid", "user-2"))
                        .authorities(token -> SecurityConfig.rolesConverter().convert(token)));

        // when
        final var result = mvc.perform(request);

        // then
        result.andExpect(status().isForbidden());
        assertThat(idOf(HOME)).isPositive();
    }

    @ParameterizedTest(name = "{0}")
    @CsvSource({
            "same browser and network, 203.0.113.77, Mozilla/5.0 (Windows NT 10.0; rv:151.0) Gecko/20100101 Firefox/151.0, true",
            "other network, 198.51.100.9, Mozilla/5.0 (Windows NT 10.0; rv:150.0) Gecko/20100101 Firefox/150.0, false",
            "other browser, 203.0.113.77, curl/8.14, false"})
    void givenConfirmedPortalDevice_whenNextcloudLogin_thenOnlyTheSameClientIsKnown(
            final String description, final String ip, final String userAgent, final boolean confirmed) throws Exception {
        // given
        newDevice(HOME);

        // when
        importLogin("SUCCESS", "2026-12-27", "user-1", ip, userAgent, 1);

        // then
        assertThat(jdbc.sql("SELECT confirmed FROM security_login WHERE service = 'NEXTCLOUD'")
                .query(Boolean.class).single()).isEqualTo(confirmed);
    }

    @Test
    void givenSyncApp_whenItsNetworkChanges_thenItIsTheSameDevice() throws Exception {
        // given
        importLogin("SUCCESS", "2026-12-26", "user-1", "2001:db8:1::5", "Mozilla/5.0 (Android) Nextcloud-android/33.0", 1);

        // when
        importLogin("SUCCESS", "2026-12-27", "user-1", "198.51.100.9", "Mozilla/5.0 (Android) Nextcloud-android/33.1", 4);

        // then
        assertThat(jdbc.sql("SELECT ip FROM security_login").query(String.class).list())
                .containsExactly("198.51.100.9");
    }

    @Test
    void givenConfirmedFailedLogin_whenItHappensTheNextDay_thenItIsOpenAgain() throws Exception {
        // given
        importLogin("FAILED", "2026-12-26", "admin", HOME, FIREFOX, 1);
        importLogin("FAILED", "2026-12-26", "admin", HOME, FIREFOX, 3);
        jdbc.sql("UPDATE security_login SET confirmed = TRUE").update();

        // when
        importLogin("FAILED", "2026-12-27", "admin", HOME, FIREFOX, 1);

        // then
        assertThat(monitor.overview().logins()).extracting(Login::attempts, Login::confirmed)
                .containsExactly(tuple(1, false), tuple(3, true));
    }

    @Test
    void givenVulnerabilities_whenReading_thenListedWithTheSourcesThatFailed() throws Exception {
        // given
        Files.writeString(dir.resolve("vulnerabilities.json"), """
                {"generatedAt":"%s","sources":[{"id":"dependabot","state":"FAIL"},{"id":"debian","state":"OK"}],
                 "vulnerabilities":[{"id":"debian-openssl","source":"DEBIAN","severity":null,"title":"openssl"}]}"""
                .formatted(Instant.now()));

        // when
        final var result = mvc.perform(from(get("/api/security"), HOME, null));

        // then
        result.andExpect(jsonPath("$.vulnerabilities[0].title").value("openssl"))
                .andExpect(jsonPath("$.problems", contains("logins", "vulnerabilities.dependabot")));
    }

    @Test
    void givenBrokenFile_whenReading_thenItCountsAsAProblem() throws Exception {
        // given
        Files.writeString(dir.resolve("vulnerabilities.json"), "{\"generatedAt\":");

        // when
        final var result = mvc.perform(from(get("/api/security"), HOME, null));

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$.vulnerabilities", empty()))
                .andExpect(jsonPath("$.problems", contains("logins", "vulnerabilities")));
    }

    @Test
    void givenDevExamples_whenReading_thenBothFilesAreValid() {
        // given
        final var dev = new SecurityMonitor("dev", new LoginRegistry(jdbc),
                JsonMapper.builder().build(),
                Clock.fixed(Instant.parse("2026-12-27T13:31:00Z"), ZoneOffset.UTC));

        // when
        final var overview = dev.overview();

        // then
        assertThat(overview.problems()).isEmpty();
        assertThat(overview.vulnerabilities()).hasSize(2);
    }
}
