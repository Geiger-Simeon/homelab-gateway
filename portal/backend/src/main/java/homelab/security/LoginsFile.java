package homelab.security;

import java.time.Instant;
import java.util.List;

import homelab.security.Login.Result;
import homelab.security.Login.Service;

/**
 * Layout of logins.json, written by homelab-security on the pi.
 */
record LoginsFile(Instant generatedAt, List<SourceState> sources, List<Entry> logins) implements CollectedFile {

    /**
     * All logins of one day with the same account, address and browser.
     *
     * @param account Nextcloud user id, for Entra users the object id; empty if the login was denied before that
     */
    record Entry(String day, Service service, Result result, String account, String ip, String userAgent,
                 int attempts, Instant first, Instant last) {
    }

    @Override
    public boolean complete() {
        return CollectedFile.super.complete() && logins != null && logins.stream().allMatch(l -> l != null
                && l.day() != null && l.service() != null && l.result() != null && l.first() != null
                && l.last() != null && l.ip() != null && l.ip().matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}|[0-9a-fA-F:]{2,39}"));
    }
}
