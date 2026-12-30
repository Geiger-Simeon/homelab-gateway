package homelab.security;

import java.time.Instant;
import java.util.List;

/**
 * What both files of homelab-security have in common.
 */
interface CollectedFile {

    Instant generatedAt();

    List<SourceState> sources();

    default boolean complete() {
        return generatedAt() != null && sources() != null
                && sources().stream().allMatch(s -> s != null && s.id() != null && s.state() != null);
    }
}
