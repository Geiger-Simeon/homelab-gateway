package homelab.security;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

import homelab.security.Login.Result;
import homelab.security.Login.Service;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Which devices logged in, and whose logins failed. A new device stays unconfirmed until the user confirms it
 * from a confirmed one; only the first portal device of a user is trusted right away.
 */
@Component
public class LoginRegistry {

    static final Duration KEEP_FAILED = Duration.ofDays(30);
    // requests write to the database only this often per device
    private static final Duration TOUCH_INTERVAL = Duration.ofMinutes(5);
    // the first page load sends several requests before the browser has the cookie
    private static final Duration SAME_PAGE_LOAD = Duration.ofMinutes(1);

    private static final RowMapper<Login> LOGIN = (rs, n) -> new Login(rs.getLong("id"),
            Service.valueOf(rs.getString("service")), Result.valueOf(rs.getString("result")), rs.getString("account"),
            rs.getString("ip"), rs.getString("user_agent"),
            rs.getObject("first_seen", LocalDateTime.class).toInstant(ZoneOffset.UTC),
            rs.getObject("last_seen", LocalDateTime.class).toInstant(ZoneOffset.UTC),
            rs.getInt("attempts"), rs.getBoolean("confirmed"));

    private final JdbcClient jdbc;
    private final Clock clock;
    // fingerprint of the cookie -> last write
    private final Map<String, Touch> touched = new ConcurrentHashMap<>();

    @Autowired
    public LoginRegistry(final JdbcClient jdbc) {
        this(jdbc, Clock.systemUTC());
    }

    LoginRegistry(final JdbcClient jdbc, final Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /**
     * Someone signed in at the portal.
     */
    public record Visitor(String userId, String account, String ip, String userAgent) {

        public Visitor {
            account = cut(account, 120);
            ip = cut(ip, 45);
            userAgent = cut(userAgent, 250);
        }
    }

    public enum Seen {
        /** known device, nothing to do */
        KNOWN,
        /** known device, extend the cookie */
        RENEW,
        /** no known device behind this cookie */
        UNKNOWN
    }

    private record Touch(String userId, String ip, Instant at) {
    }

    /**
     * Known device: remembers when and from where it was last used.
     */
    public Seen seen(final String deviceToken, final Visitor visitor) {
        final String fingerprint = ClientFingerprint.sha256(deviceToken);
        final Instant now = clock.instant();
        final Touch last = touched.get(fingerprint);
        if (last != null && last.userId().equals(visitor.userId()) && last.ip().equals(visitor.ip())
                && last.at().plus(TOUCH_INTERVAL).isAfter(now)) {
            return Seen.KNOWN;
        }
        final int updated = jdbc.sql("""
                        UPDATE security_login SET last_seen = ?, ip = ?, user_agent = ?
                        WHERE fingerprint = ? AND user_id = ? AND service = 'PORTAL' AND result = 'SUCCESS'""")
                .params(utc(now), visitor.ip(), visitor.userAgent(), fingerprint, visitor.userId())
                .update();
        if (updated == 0) {
            return Seen.UNKNOWN;
        }
        touched.put(fingerprint, new Touch(visitor.userId(), visitor.ip(), now));
        return Seen.RENEW;
    }

    /**
     * New device at the portal. Synchronized because the first page load sends several requests at once.
     *
     * @return false if the same page load already registered it with another token
     */
    public synchronized boolean register(final String deviceToken, final Visitor visitor) {
        final Instant now = clock.instant();
        final boolean samePageLoad = jdbc.sql("""
                        SELECT COUNT(*) FROM security_login WHERE service = 'PORTAL' AND result = 'SUCCESS'
                        AND user_id = ? AND ip = ? AND user_agent = ? AND first_seen > ?""")
                .params(visitor.userId(), visitor.ip(), visitor.userAgent(), utc(now.minus(SAME_PAGE_LOAD)))
                .query(Integer.class).single() > 0;
        if (samePageLoad) {
            return false;
        }
        final boolean first = jdbc.sql("""
                        SELECT COUNT(*) FROM security_login
                        WHERE service = 'PORTAL' AND result = 'SUCCESS' AND user_id = ?""")
                .param(visitor.userId()).query(Integer.class).single() == 0;
        insert(ClientFingerprint.sha256(deviceToken), Service.PORTAL, Result.SUCCESS, visitor.userId(),
                visitor.account(), visitor.ip(), visitor.userAgent(), now, now, 1, first);
        return true;
    }

    public boolean isConfirmed(final String deviceToken, final String userId) {
        return deviceToken != null && jdbc.sql("""
                        SELECT COUNT(*) FROM security_login
                        WHERE fingerprint = ? AND user_id = ? AND service = 'PORTAL' AND confirmed = TRUE""")
                .params(ClientFingerprint.sha256(deviceToken), userId).query(Integer.class).single() > 0;
    }

    /**
     * @return false if there is no such entry
     */
    public boolean confirm(final long id) {
        return jdbc.sql("UPDATE security_login SET confirmed = TRUE WHERE id = ?").param(id).update() > 0;
    }

    /**
     * Takes over one entry of the file from the pi's logs. The same entry comes again with every file.
     */
    public synchronized void record(final LoginsFile.Entry e) {
        final String account = cut(e.account(), 120);
        final String ip = cut(e.ip(), 45);
        final String userAgent = cut(e.userAgent(), 250);
        if (e.result() != Result.SUCCESS && e.last().isBefore(clock.instant().minus(KEEP_FAILED))) {
            return;
        }
        final String fingerprint = fingerprint(e, account, ip, userAgent);

        final Optional<Login> existing = jdbc.sql("SELECT * FROM security_login WHERE fingerprint = ?")
                .param(fingerprint).query(LOGIN).optional();
        if (existing.isPresent()) {
            final Login known = existing.get();
            if (e.last().isAfter(known.lastSeen()) || e.attempts() > known.attempts()) {
                final Instant last = e.last().isAfter(known.lastSeen()) ? e.last() : known.lastSeen();
                jdbc.sql("UPDATE security_login SET last_seen = ?, attempts = ?, ip = ?, user_agent = ? WHERE id = ?")
                        .params(utc(last), Math.max(e.attempts(), known.attempts()), ip, userAgent, known.id())
                        .update();
            }
            return;
        }
        final boolean success = e.result() == Result.SUCCESS;
        // nextcloud only knows the entra object id, the portal the name that belongs to it
        final String name = success ? portalAccount(account).orElse(account) : account;
        insert(fingerprint, e.service(), e.result(), success ? account : null, name, ip, userAgent,
                e.first(), e.last(), e.attempts(), success && usedByConfirmedDevice(account, ip, userAgent));
    }

    /**
     * Unconfirmed ones on top, successful logins before failed ones so a flood of those can't push them out.
     */
    public List<Login> all() {
        return jdbc.sql("""
                        SELECT * FROM security_login
                        ORDER BY confirmed, CASE WHEN result = 'SUCCESS' THEN 0 ELSE 1 END, last_seen DESC, id DESC
                        LIMIT 200""")
                .query(LOGIN).list();
    }

    public void dropOldFailed() {
        jdbc.sql("DELETE FROM security_login WHERE result <> 'SUCCESS' AND last_seen < ?")
                .param(utc(clock.instant().minus(KEEP_FAILED))).update();
    }

    private static String fingerprint(final LoginsFile.Entry e, final String account, final String ip,
                                      final String userAgent) {
        if (e.result() != Result.SUCCESS) {
            // a confirmed typo from today must not hide attempts tomorrow
            return ClientFingerprint.sha256(e.service().name(), e.result().name(), e.day(), account, ip, userAgent);
        }
        final String network = ClientFingerprint.syncApp(userAgent) ? "" : ClientFingerprint.network(ip);
        return ClientFingerprint.sha256(e.service().name(), e.result().name(), account, network,
                ClientFingerprint.family(userAgent));
    }

    /**
     * The same browser in the same network is a confirmed device at the portal, so it isn't unknown at Nextcloud.
     */
    private boolean usedByConfirmedDevice(final String userId, final String ip, final String userAgent) {
        return jdbc.sql("""
                        SELECT * FROM security_login
                        WHERE service = 'PORTAL' AND result = 'SUCCESS' AND confirmed = TRUE AND user_id = ?""")
                .param(userId).query(LOGIN).list().stream()
                .anyMatch(d -> ClientFingerprint.network(d.ip()).equals(ClientFingerprint.network(ip))
                        && ClientFingerprint.family(d.userAgent()).equals(ClientFingerprint.family(userAgent)));
    }

    private Optional<String> portalAccount(final String userId) {
        return jdbc.sql("""
                        SELECT account FROM security_login
                        WHERE service = 'PORTAL' AND user_id = ? ORDER BY last_seen DESC LIMIT 1""")
                .param(userId).query(String.class).optional();
    }

    private void insert(final String fingerprint, final Service service, final Result result, final String userId,
                        final String account, final String ip, final String userAgent, final Instant first,
                        final Instant last, final int attempts, final boolean confirmed) {
        jdbc.sql("""
                        INSERT INTO security_login (fingerprint, service, result, user_id, account, ip, user_agent,
                            first_seen, last_seen, attempts, confirmed)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""")
                .params(fingerprint, service.name(), result.name(), userId, account, ip, userAgent,
                        utc(first), utc(last), attempts, confirmed)
                .update();
    }

    // DATETIME rounds in mariadb, a rounded up value would never match again
    private static LocalDateTime utc(final Instant instant) {
        return LocalDateTime.ofInstant(instant.truncatedTo(ChronoUnit.SECONDS), ZoneOffset.UTC);
    }

    private static String cut(final String value, final int max) {
        final String text = value == null ? "" : value;
        return text.length() > max ? text.substring(0, max) : text;
    }
}
