package homelab.auth;

import org.springframework.security.oauth2.jwt.Jwt;

/**
 * Stable key for data that belongs to one user: the Entra object id ({@code oid}), which survives a renamed
 * UPN or email. Falls back to {@code sub} for tokens without it (dev profile).
 */
public final class UserId {

    private UserId() {
    }

    public static String of(final Jwt jwt) {
        final String oid = jwt.getClaimAsString("oid");
        return oid != null && !oid.isBlank() ? oid : jwt.getSubject();
    }
}
