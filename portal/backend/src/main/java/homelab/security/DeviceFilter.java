package homelab.security;

import java.io.IOException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;

import homelab.auth.CurrentUser;
import homelab.auth.UserId;
import homelab.security.LoginRegistry.Seen;
import homelab.security.LoginRegistry.Visitor;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Gives every browser its own long-lived cookie and registers a signed-in one without it as a new device.
 * Runs before the role check, so a stolen session is noticed whatever endpoint it calls.
 */
public class DeviceFilter extends OncePerRequestFilter {

    static final String COOKIE = "__Host-hl_device";
    // browsers cap it at 400 days, every use extends it
    private static final Duration COOKIE_AGE = Duration.ofDays(400);
    private static final Logger log = LoggerFactory.getLogger(DeviceFilter.class);

    private final LoginRegistry logins;
    private final SecureRandom random = new SecureRandom();

    public DeviceFilter(final LoginRegistry logins) {
        this.logins = logins;
    }

    @Override
    protected void doFilterInternal(final HttpServletRequest request, final HttpServletResponse response,
                                    final FilterChain chain) throws ServletException, IOException {
        final Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth instanceof final JwtAuthenticationToken token) {
            try {
                recognize(token, request, response);
            } catch (final RuntimeException e) {
                // the portal has to work even if this doesn't
                log.warn("device not checked: {}", e.toString());
            }
        }
        chain.doFilter(request, response);
    }

    private void recognize(final JwtAuthenticationToken token, final HttpServletRequest request,
                           final HttpServletResponse response) {
        // nginx sets X-Real-IP and is the only one that reaches the api
        final String realIp = request.getHeader("X-Real-IP");
        final Visitor visitor = new Visitor(UserId.of(token.getToken()), CurrentUser.from(token.getToken()).email(),
                realIp == null ? request.getRemoteAddr() : realIp, request.getHeader(HttpHeaders.USER_AGENT));

        final String device = deviceToken(request);
        final Seen seen = device == null ? Seen.UNKNOWN : logins.seen(device, visitor);
        if (seen == Seen.RENEW) {
            setCookie(response, device);
        } else if (seen == Seen.UNKNOWN) {
            final byte[] bytes = new byte[32];
            random.nextBytes(bytes);
            final String created = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
            if (logins.register(created, visitor)) {
                setCookie(response, created);
            }
        }
    }

    static String deviceToken(final HttpServletRequest request) {
        final Cookie[] cookies = request.getCookies();
        return cookies == null ? null : Arrays.stream(cookies)
                .filter(c -> COOKIE.equals(c.getName()))
                .map(Cookie::getValue)
                .findFirst().orElse(null);
    }

    private static void setCookie(final HttpServletResponse response, final String value) {
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(COOKIE, value)
                .secure(true).httpOnly(true).sameSite("Lax").path("/").maxAge(COOKIE_AGE)
                .build().toString());
    }
}
