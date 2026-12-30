package homelab.security;

import java.time.Instant;
import java.util.List;

/**
 * Layout of vulnerabilities.json, written by homelab-security on the pi.
 */
record VulnerabilitiesFile(Instant generatedAt, List<SourceState> sources, List<Vulnerability> vulnerabilities)
        implements CollectedFile {

    @Override
    public boolean complete() {
        return CollectedFile.super.complete() && vulnerabilities != null && vulnerabilities.stream()
                .allMatch(v -> v != null && v.id() != null && v.source() != null && v.title() != null);
    }
}
