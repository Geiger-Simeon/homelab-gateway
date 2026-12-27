package homelab.security;

import homelab.auth.UserId;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/security")
public class SecurityController {

    private final SecurityMonitor monitor;
    private final LoginRegistry logins;

    public SecurityController(final SecurityMonitor monitor, final LoginRegistry logins) {
        this.monitor = monitor;
        this.logins = logins;
    }

    @GetMapping
    public ResponseEntity<SecurityMonitor.Overview> overview() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(monitor.overview());
    }

    /**
     * "That was me". Only from a confirmed device, otherwise an intruder could confirm the own login.
     */
    @PostMapping("/logins/{id}/confirm")
    public ResponseEntity<Void> confirm(@AuthenticationPrincipal final Jwt jwt, final HttpServletRequest request,
                                        @PathVariable final long id) {
        if (!logins.isConfirmed(DeviceFilter.deviceToken(request), UserId.of(jwt))) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        return logins.confirm(id) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }
}
