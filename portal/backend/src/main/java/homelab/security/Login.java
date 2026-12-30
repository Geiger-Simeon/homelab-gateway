package homelab.security;

import java.time.Instant;

/**
 * A device that logged in, or an address whose logins failed.
 *
 * @param confirmed the user said "that was me", or it is the first device of the portal
 */
public record Login(long id, Service service, Result result, String account, String ip, String userAgent,
                    Instant firstSeen, Instant lastSeen, int attempts, boolean confirmed) {

    public enum Service {
        PORTAL,
        NEXTCLOUD
    }

    /**
     * FAILED is a wrong password, DENIED a login Entra let through but the app didn't (no app role), or a broken one.
     */
    public enum Result {
        SUCCESS,
        FAILED,
        DENIED
    }
}
