package homelab.system;

import java.time.Instant;
import java.util.List;

/**
 * What /api/system returns. {@code stale} is set when the timer hasn't written the file for a while.
 */
public record SystemStatus(Instant generatedAt, boolean stale, List<Check> checks) {

    /**
     * @param group host the value belongs to ("Pi", "VPS"), optional; the panel shows one heading per group
     */
    public record Check(String id, String label, String value, State state, String group) {
    }

    public enum State {
        OK,
        WARN,
        FAIL,
        INFO
    }
}
